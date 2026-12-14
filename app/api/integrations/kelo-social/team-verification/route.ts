import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

function authorized(request: Request): boolean {
  const expected = process.env.KELO_SOCIAL_SHARED_SECRET || "";
  const received = request.headers.get("x-kelo-secret") || "";
  if (!expected || expected.length !== received.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}

const TYPES = new Set(["human", "enterprise", "media", "university", "association", "institution", "political-party", "ai"]);

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });

  try {
    const body = await request.json();
    const did = typeof body.did === "string" ? body.did.trim() : "";
    const handle = typeof body.handle === "string" ? body.handle.trim().replace(/^@/, "").toLowerCase() : "";
    const action = body.action === "revoke" ? "revoke" : body.action === "approve" ? "approve" : null;
    const verificationType = typeof body.verificationType === "string" && TYPES.has(body.verificationType) ? body.verificationType : "human";

    if (!/^did:[a-z0-9]+:.+$/i.test(did) || !handle || !action) {
      return NextResponse.json({ error: "Identité ou action invalide." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();
    const status = action === "approve" ? "approved" : "rejected";

    const { error } = await supabase.from("kelo_id_profiles").upsert({
      did,
      handle,
      verification_status: status,
      verification_type: verificationType,
      verification_source: "kelo-social-team",
      verified_at: action === "approve" ? now : null,
      current_request_id: null,
    }, { onConflict: "did" });
    if (error) throw error;

    // A team approval is authoritative: Kelo Social does not need a Kelo ID code.
    // Remove any outstanding codes so an old code cannot be used later.
    const { error: tokenError } = await supabase.from("kelo_id_link_tokens")
      .delete().eq("subject_did", did).is("used_at", null);
    if (tokenError) throw tokenError;

    await supabase.from("kelo_id_audit_logs").insert({
      actor_did: "kelo-social-team",
      action: action === "approve" ? "verification_approved_by_kelo_social" : "verification_revoked_by_kelo_social",
      target_did: did,
      metadata: { handle, verification_type: verificationType, source: "kelo-social-team" },
    });

    await supabase.from("kelo_id_notifications").insert({
      title: action === "approve" ? "Vérification effectuée par Kelo Social" : "Vérification Kelo Social retirée",
      body: action === "approve"
        ? "L’équipe Kelo Social a vérifié votre compte. Votre statut Kelo ID est synchronisé : aucun code Kelo ID n’est nécessaire."
        : "L’équipe Kelo Social a retiré la vérification associée à votre compte.",
      url: process.env.NEXT_PUBLIC_APP_URL || "/",
      kind: action === "approve" ? "verification_approved" : "system",
      target_scope: "did",
      target_did: did,
      created_by_did: "kelo-social-team",
      published_at: now,
      metadata: { source: "kelo-social-team", action, verification_type: verificationType },
    });

    return NextResponse.json({
      success: true,
      verificationStatus: status,
      verificationSource: "kelo-social-team",
      verifiedAt: action === "approve" ? now : null,
      codeRequired: false,
    });
  } catch (error) {
    console.error("[Kelo Social team verification sync]", error);
    return NextResponse.json({ error: "Synchronisation de la vérification impossible." }, { status: 500 });
  }
}
