import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

function authorized(request: Request): boolean {
  const expected = process.env.KELO_SOCIAL_SHARED_SECRET || "";
  const received = request.headers.get("x-kelo-secret") || "";
  if (!expected || expected.length !== received.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });

  try {
    const body = await request.json();
    const code = String(body.code || "").trim().toUpperCase();
    if (!code) return NextResponse.json({ error: "Code manquant." }, { status: 400 });

    const supabase = getSupabaseAdmin();
    const { data: token } = await supabase
      .from("kelo_id_link_tokens")
      .select("id, subject_did, purpose, expires_at, used_at")
      .eq("code", code)
      .eq("purpose", "kelo_social_verification")
      .maybeSingle();

    if (!token || token.used_at || new Date(token.expires_at).getTime() <= Date.now()) {
      return NextResponse.json({ error: "Code invalide, expiré ou déjà utilisé." }, { status: 400 });
    }

    const { data: profile } = await supabase
      .from("kelo_id_profiles")
      .select("handle, verification_status, verification_type")
      .eq("did", token.subject_did)
      .maybeSingle();

    if (profile?.verification_status !== "approved") {
      return NextResponse.json({ error: "Ce compte n’est pas vérifié." }, { status: 403 });
    }

    const now = new Date().toISOString();
    const { error: consumeError } = await supabase
      .from("kelo_id_link_tokens")
      .update({ used_at: now })
      .eq("id", token.id)
      .is("used_at", null);

    if (consumeError) throw consumeError;

    await supabase.from("kelo_id_profiles")
      .update({ kelo_social_linked_at: now })
      .eq("did", token.subject_did);

    await supabase.from("kelo_id_audit_logs").insert({
      actor_did: "kelo-social",
      action: "verification_code_redeemed",
      target_did: token.subject_did,
      metadata: {
        token_id: token.id,
        verification_type: profile.verification_type || "human",
      },
    });

    return NextResponse.json({
      success: true,
      verified: true,
      did: token.subject_did,
      handle: profile.handle,
      verificationType: profile.verification_type || "human",
    });
  } catch (error) {
    console.error("[codes/redeem]", error);
    return NextResponse.json({ error: "Validation du code impossible." }, { status: 500 });
  }
}
