import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export async function POST(request: Request) {
  const session = getSession();
  if (!session) {
    return NextResponse.json({ error: "Connectez-vous à Kelo ID pour continuer." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const code = String(body?.code || "").toUpperCase().replace(/[\s-]/g, "");

    if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(code)) {
      return NextResponse.json({ error: "Le code doit contenir 12 caractères." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: profile, error: profileError } = await supabase
      .from("kelo_id_profiles")
      .select("verification_status, kelo_social_app_password_encrypted")
      .eq("did", session.did)
      .maybeSingle();

    if (profileError) throw profileError;
    if (profile?.verification_status !== "approved") {
      return NextResponse.json({ error: "Votre compte Kelo ID doit être vérifié pour autoriser une connexion." }, { status: 403 });
    }
    if (!profile.kelo_social_app_password_encrypted) {
      return NextResponse.json({
        error: "Reconnectez-vous une fois à Kelo ID pour activer la connexion sécurisée avec Kelo Social, puis réessayez.",
        code: "KELO_SOCIAL_QR_SETUP_REQUIRED",
      }, { status: 409 });
    }

    const { data: challenge, error: challengeError } = await supabase
      .from("kelo_id_qr_challenges")
      .select("id, purpose, status, expires_at, subject_did")
      .eq("client_state", code)
      .eq("purpose", "kelo_social_login")
      .maybeSingle();

    if (challengeError) throw challengeError;
    if (!challenge || challenge.status !== "pending" || challenge.subject_did || new Date(challenge.expires_at).getTime() <= Date.now()) {
      return NextResponse.json({ error: "Code invalide, expiré ou déjà utilisé. Générez un nouveau code sur Kelo Social." }, { status: 400 });
    }

    const now = new Date().toISOString();
    const { data: approved, error: approveError } = await supabase
      .from("kelo_id_qr_challenges")
      .update({
        status: "approved",
        subject_did: session.did,
        subject_handle: session.handle,
        approved_at: now,
      })
      .eq("id", challenge.id)
      .eq("status", "pending")
      .is("subject_did", null)
      .gt("expires_at", now)
      .select("id")
      .maybeSingle();

    if (approveError) throw approveError;
    if (!approved) {
      return NextResponse.json({ error: "Ce code vient d’être utilisé ou a expiré. Générez-en un nouveau." }, { status: 409 });
    }

    await supabase.from("kelo_id_audit_logs").insert({
      actor_did: session.did,
      action: "login_code_approved",
      target_did: session.did,
      metadata: { challenge_id: challenge.id, method: "manual_code" },
    });

    return NextResponse.json({ success: true, message: "Code accepté. Kelo Social va ouvrir votre compte." });
  } catch (error) {
    console.error("[link/code/approve]", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Validation du code impossible.",
    }, { status: 500 });
  }
}
