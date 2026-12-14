import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";

function getChallengeFromRequest(request: Request): string {
  return (
    new URL(request.url).searchParams
      .get("challenge")
      ?.trim() || ""
  );
}

export async function GET(request: Request) {
  const session = getSession();

  if (!session) {
    return NextResponse.json(
      { error: "Connexion requise." },
      { status: 401 }
    );
  }

  try {
    const challenge = getChallengeFromRequest(request);

    if (!challenge) {
      return NextResponse.json(
        { error: "QR invalide." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    const { data: profile } = await supabase
      .from("kelo_id_profiles")
      .select(
        "verification_status, kelo_social_app_password_encrypted"
      )
      .eq("did", session.did)
      .maybeSingle();

    if (
      profile?.verification_status !== "approved"
    ) {
      return NextResponse.json(
        {
          error:
            "Votre identité doit d’abord être vérifiée.",
        },
        { status: 403 }
      );
    }

    const { data: qr, error } = await supabase
      .from("kelo_id_qr_challenges")
      .select("id, purpose, status, expires_at, subject_did")
      .eq("id", challenge)
      .maybeSingle();

    if (error || !qr) {
      return NextResponse.json(
        { error: "QR introuvable." },
        { status: 404 }
      );
    }

    const expired =
      new Date(qr.expires_at).getTime() <= Date.now();

    // Une reprise mobile peut relire le même QR après son approbation. Pour
    // une connexion et le même DID, on considère cette lecture comme valide.
    if (
      qr.purpose === "kelo_social_login" &&
      qr.subject_did === session.did &&
      (qr.status === "approved" || qr.status === "consumed")
    ) {
      return NextResponse.json({
        success: true,
        purpose: qr.purpose,
        status: qr.status,
        expiresAt: qr.expires_at,
        alreadyApproved: true,
      });
    }

    if (qr.status !== "pending" || expired) {
      return NextResponse.json(
        { error: "Ce QR est invalide ou expiré." },
        { status: 400 }
      );
    }

    if (
      qr.purpose === "kelo_social_login" &&
      !profile.kelo_social_app_password_encrypted
    ) {
      return NextResponse.json(
        {
          error:
            "Reconnectez-vous une seule fois à Kelo ID pour activer la connexion QR réutilisable. Après cela, vous n’aurez plus à ressaisir vos identifiants pour chaque QR.",
          code: "KELO_SOCIAL_QR_SETUP_REQUIRED",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      purpose: qr.purpose,
      status: qr.status,
      expiresAt: qr.expires_at,
    });
  } catch (error) {
    console.error("[qr/approve:get]", error);

    return NextResponse.json(
      { error: "Lecture du QR impossible." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const session = getSession();

  if (!session) {
    return NextResponse.json(
      { error: "Connexion requise." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const challenge = String(
      body.challenge || ""
    ).trim();

    if (!challenge) {
      return NextResponse.json(
        { error: "QR invalide." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    const { data: profile } = await supabase
      .from("kelo_id_profiles")
      .select(
        "verification_status, kelo_social_app_password_encrypted"
      )
      .eq("did", session.did)
      .maybeSingle();

    if (
      profile?.verification_status !== "approved"
    ) {
      return NextResponse.json(
        {
          error:
            "Votre identité doit d’abord être vérifiée.",
        },
        { status: 403 }
      );
    }

    const { data: qr, error: qrError } =
      await supabase
        .from("kelo_id_qr_challenges")
        .select("id, purpose, status, expires_at, subject_did")
        .eq("id", challenge)
        .maybeSingle();

    if (qrError || !qr) {
      return NextResponse.json(
        { error: "Ce QR est introuvable." },
        { status: 404 }
      );
    }

    const expired =
      new Date(qr.expires_at).getTime() <= Date.now();

    // Idempotence mobile : si le même compte a déjà approuvé ce QR de login,
    // une requête rejouée après retour d'application est un succès, pas une
    // erreur. Un autre DID ne peut pas profiter de cette tolérance.
    if (
      qr.purpose === "kelo_social_login" &&
      qr.subject_did === session.did &&
      (qr.status === "approved" || qr.status === "consumed")
    ) {
      return NextResponse.json({
        success: true,
        purpose: qr.purpose,
        alreadyApproved: true,
      });
    }

    if (qr.status !== "pending" || expired) {
      return NextResponse.json(
        { error: "Ce QR est invalide ou expiré." },
        { status: 400 }
      );
    }

    if (
      qr.purpose === "kelo_social_login" &&
      !profile.kelo_social_app_password_encrypted
    ) {
      return NextResponse.json(
        {
          error:
            "Reconnectez-vous une seule fois à Kelo ID pour activer la connexion QR réutilisable. Ensuite, vos prochains QR fonctionneront directement.",
          code: "KELO_SOCIAL_QR_SETUP_REQUIRED",
        },
        { status: 409 }
      );
    }

    const now = new Date().toISOString();

    const { data: updatedQr, error: updateError } =
      await supabase
        .from("kelo_id_qr_challenges")
        .update({
          status: "approved",
          subject_did: session.did,
          subject_handle: session.handle,
          approved_at: now,
        })
        .eq("id", challenge)
        .eq("status", "pending")
        .select("id, purpose, status, subject_did")
        .maybeSingle();

    if (updateError) {
      throw updateError;
    }

    if (!updatedQr) {
      // Une requête concurrente peut avoir approuvé le QR quelques
      // millisecondes avant celle-ci. On relit l'état avant de déclarer une
      // erreur afin que le flux soit réellement idempotent.
      const { data: currentQr } = await supabase
        .from("kelo_id_qr_challenges")
        .select("purpose, status, subject_did")
        .eq("id", challenge)
        .maybeSingle();

      if (
        currentQr?.purpose === "kelo_social_login" &&
        currentQr.subject_did === session.did &&
        (currentQr.status === "approved" || currentQr.status === "consumed")
      ) {
        return NextResponse.json({
          success: true,
          purpose: currentQr.purpose,
          alreadyApproved: true,
        });
      }

      return NextResponse.json(
        {
          error:
            "Ce QR a déjà été utilisé ou vient d’expirer.",
        },
        { status: 409 }
      );
    }

    if (
      qr.purpose ===
      "kelo_social_verification"
    ) {
      await supabase
        .from("kelo_id_profiles")
        .update({
          kelo_social_linked_at: now,
        })
        .eq("did", session.did);
    }

    await supabase
      .from("kelo_id_audit_logs")
      .insert({
        actor_did: session.did,
        action:
          qr.purpose === "kelo_social_login"
            ? "login_qr_approved"
            : "verification_qr_approved",
        target_did: session.did,
        metadata: {
          challenge_id: challenge,
          reusable_session: true,
        },
      });

    return NextResponse.json({
      success: true,
      purpose: qr.purpose,
    });
  } catch (error) {
    console.error("[qr/approve:post]", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Confirmation impossible.",
      },
      { status: 500 }
    );
  }
}
