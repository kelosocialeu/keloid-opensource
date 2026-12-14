import { NextResponse } from "next/server";

import { getSupabaseAdmin } from "@/lib/supabase";

function normalizePds(value: string): string {
  const pds = value.trim().replace(/\/$/, "");
  if (!pds.startsWith("https://")) throw new Error("PDS HTTPS requis.");
  return pds;
}

export async function POST(request: Request) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const accessJwt = authorization.startsWith("Bearer ")
      ? authorization.slice(7).trim()
      : "";
    if (!accessJwt) {
      return NextResponse.json({ error: "Session AT Protocol requise." }, { status: 401 });
    }

    const body = await request.json();
    const challenge = String(body.challenge || "").trim();
    const pdsUrl = normalizePds(String(body.pdsUrl || ""));
    if (!challenge) return NextResponse.json({ error: "QR invalide." }, { status: 400 });

    const sessionResponse = await fetch(`${pdsUrl}/xrpc/com.atproto.server.getSession`, {
      headers: { Authorization: `Bearer ${accessJwt}`, Accept: "application/json" },
      cache: "no-store",
    });
    const sessionData = await sessionResponse.json().catch(() => ({}));
    if (!sessionResponse.ok || !sessionData.did) {
      return NextResponse.json({ error: "Session AT Protocol invalide." }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();
    const { data: profile, error: profileError } = await supabase
      .from("kelo_id_profiles")
      .select("verification_status")
      .eq("did", sessionData.did)
      .maybeSingle();
    if (profileError) throw profileError;
    if (profile?.verification_status !== "approved") {
      return NextResponse.json({ error: "Votre identité doit d’abord être vérifiée." }, { status: 403 });
    }

    const { data: qr, error: qrError } = await supabase
      .from("kelo_id_qr_challenges")
      .select("id, purpose, status, expires_at, subject_did")
      .eq("id", challenge)
      .maybeSingle();
    if (qrError) throw qrError;
    if (!qr) return NextResponse.json({ error: "QR introuvable." }, { status: 404 });
    if (qr.purpose !== "kelo_social_login") {
      return NextResponse.json({ error: "Ce QR n’est pas un QR de connexion." }, { status: 400 });
    }
    if (new Date(qr.expires_at).getTime() <= Date.now()) {
      return NextResponse.json({ error: "Ce QR a expiré." }, { status: 400 });
    }

    if (qr.status === "approved" || qr.status === "consumed") {
      if (qr.subject_did !== sessionData.did) {
        return NextResponse.json({ error: "Ce QR est déjà associé à un autre compte." }, { status: 409 });
      }
      return NextResponse.json({ success: true, purpose: qr.purpose, alreadyApproved: true });
    }

    if (qr.status !== "pending") {
      return NextResponse.json({ error: "Ce QR n’est plus disponible." }, { status: 409 });
    }

    const now = new Date().toISOString();
    const { data: updated, error: updateError } = await supabase
      .from("kelo_id_qr_challenges")
      .update({
        status: "approved",
        subject_did: sessionData.did,
        subject_handle: sessionData.handle || null,
        approved_at: now,
      })
      .eq("id", challenge)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (updateError) throw updateError;

    if (!updated) {
      return NextResponse.json({ error: "Ce QR vient d’être utilisé." }, { status: 409 });
    }

    await supabase.from("kelo_id_audit_logs").insert({
      actor_did: sessionData.did,
      action: "login_qr_approved_mobile",
      target_did: sessionData.did,
      metadata: { challenge_id: challenge, native_app: true },
    });

    return NextResponse.json({ success: true, purpose: qr.purpose });
  } catch (error) {
    console.error("[Kelo ID mobile QR approval]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Validation du QR impossible." },
      { status: 500 }
    );
  }
}
