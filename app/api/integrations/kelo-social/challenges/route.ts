import crypto from "crypto";
import { NextResponse } from "next/server";

import { getSupabaseAdmin } from "@/lib/supabase";
import { decryptSecureData } from "@/lib/secure-data";
import {
  createKeloSocialSession,
  type KeloSocialAppPassword,
} from "@/lib/kelo-social-app-password";

const LOGIN_REPLAY_WINDOW_MS = 2 * 60 * 1000;

function authorized(request: Request): boolean {
  const expected = process.env.KELO_SOCIAL_SHARED_SECRET || "";
  const received = request.headers.get("x-kelo-secret") || "";

  if (!expected || expected.length !== received.length) {
    return false;
  }

  return crypto.timingSafeEqual(
    Buffer.from(expected),
    Buffer.from(received)
  );
}

async function consumeChallenge(id: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const consumedAt = new Date().toISOString();

  const { data, error } = await supabase
    .from("kelo_id_qr_challenges")
    .update({
      status: "consumed",
      consumed_at: consumedAt,
    })
    .eq("id", id)
    .eq("status", "approved")
    .is("consumed_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    throw error;
  }

  return Boolean(data);
}

async function createFreshLoginSession(challenge: any) {
  const supabase = getSupabaseAdmin();

  const { data: profile } = await supabase
    .from("kelo_id_profiles")
    .select(
      "verification_status, pds_url, kelo_social_app_password_encrypted"
    )
    .eq("did", challenge.subject_did)
    .maybeSingle();

  if (profile?.verification_status !== "approved") {
    throw Object.assign(
      new Error("Ce compte Kelo ID n’est pas vérifié."),
      { status: 403, code: "KELO_ID_NOT_VERIFIED" }
    );
  }

  if (
    !profile.pds_url ||
    !profile.kelo_social_app_password_encrypted
  ) {
    throw Object.assign(
      new Error(
        "Reconnectez-vous une seule fois à Kelo ID pour activer la connexion QR réutilisable avec Kelo Social."
      ),
      { status: 409, code: "KELO_SOCIAL_QR_SETUP_REQUIRED" }
    );
  }

  let appPassword: KeloSocialAppPassword;

  try {
    appPassword = decryptSecureData<KeloSocialAppPassword>(
      profile.kelo_social_app_password_encrypted
    );

    if (!appPassword?.password) {
      throw new Error("Accès Kelo Social incomplet.");
    }
  } catch {
    throw Object.assign(
      new Error(
        "L’accès sécurisé Kelo Social est illisible. Reconnectez-vous une seule fois à Kelo ID pour le recréer."
      ),
      { status: 409, code: "KELO_SOCIAL_QR_SETUP_REQUIRED" }
    );
  }

  try {
    const freshSession = await createKeloSocialSession(
      profile.pds_url,
      challenge.subject_handle || challenge.subject_did,
      appPassword.password
    );

    if (freshSession.did !== challenge.subject_did) {
      throw new Error(
        "La session créée ne correspond pas au compte Kelo ID."
      );
    }

    return freshSession;
  } catch (sessionError) {
    console.error("[Kelo ID QR reusable session]", sessionError);

    await supabase
      .from("kelo_id_profiles")
      .update({
        kelo_social_app_password_encrypted: null,
        kelo_social_app_password_created_at: null,
      })
      .eq("did", challenge.subject_did);

    throw Object.assign(
      new Error(
        sessionError instanceof Error
          ? sessionError.message
          : "Impossible de créer la session Kelo Social."
      ),
      { status: 409, code: "KELO_SOCIAL_QR_SETUP_REQUIRED" }
    );
  }
}

function loginResponse(challenge: any, freshSession: any) {
  return NextResponse.json({
    status: "approved",
    purpose: challenge.purpose,
    did: challenge.subject_did,
    handle: freshSession.handle,
    clientState: challenge.client_state,
    atSession: freshSession,
  });
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json(
      { error: "Accès refusé." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const purpose = String(body.purpose || "");

  if (
    ![
      "kelo_social_verification",
      "kelo_social_login",
    ].includes(purpose)
  ) {
    return NextResponse.json(
      { error: "Objectif invalide." },
      { status: 400 }
    );
  }

  const id = crypto.randomUUID();
  const expiresAt = new Date(
    Date.now() + 5 * 60 * 1000
  ).toISOString();
  const supabase = getSupabaseAdmin();

  const { error } = await supabase
    .from("kelo_id_qr_challenges")
    .insert({
      id,
      purpose,
      status: "pending",
      expires_at: expiresAt,
      client_state:
        typeof body.clientState === "string"
          ? body.clientState.slice(0, 500)
          : null,
    });

  if (error) {
    throw error;
  }

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000";

  return NextResponse.json({
    id,
    expiresAt,
    qrPayload: `${appUrl}/scan?challenge=${encodeURIComponent(
      id
    )}`,
  });
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json(
      { error: "Accès refusé." },
      { status: 403 }
    );
  }

  try {
    const id =
      new URL(request.url).searchParams.get("id") || "";
    const supabase = getSupabaseAdmin();

    const { data: challenge } = await supabase
      .from("kelo_id_qr_challenges")
      .select(
        "id, purpose, status, subject_did, subject_handle, expires_at, consumed_at, client_state"
      )
      .eq("id", id)
      .maybeSingle();

    if (!challenge) {
      return NextResponse.json(
        { error: "Challenge introuvable." },
        { status: 404 }
      );
    }

    const now = Date.now();
    const expiresAt = new Date(challenge.expires_at).getTime();

    if (expiresAt <= now && challenge.status === "pending") {
      return NextResponse.json({ status: "expired" });
    }

    /*
     * Sur mobile, il existe une course normale entre :
     *  - le polling de la page Kelo Social qui récupère la session ;
     *  - le callback ouvert juste après par Kelo ID.
     *
     * Le premier appel consomme le challenge. Le second ne doit pas échouer
     * avec « Challenge déjà consommé ». Pour une connexion uniquement, on
     * autorise donc une courte reprise après consommation et on crée une
     * nouvelle session AT Protocol indépendante grâce au mot de passe
     * d'application dédié. Aucun refreshJwt n'est réutilisé entre appareils.
     */
    if (
      challenge.purpose === "kelo_social_login" &&
      (challenge.status === "consumed" || challenge.consumed_at)
    ) {
      const consumedAt = challenge.consumed_at
        ? new Date(challenge.consumed_at).getTime()
        : 0;
      const replayAllowed =
        consumedAt > 0 &&
        now - consumedAt <= LOGIN_REPLAY_WINDOW_MS &&
        now <= expiresAt + LOGIN_REPLAY_WINDOW_MS;

      if (!replayAllowed) {
        return NextResponse.json(
          { error: "Challenge déjà consommé." },
          { status: 409 }
        );
      }

      const freshSession = await createFreshLoginSession(challenge);
      return loginResponse(challenge, freshSession);
    }

    if (challenge.status !== "approved") {
      return NextResponse.json({
        status: challenge.status,
      });
    }

    if (challenge.consumed_at) {
      return NextResponse.json(
        { error: "Challenge déjà consommé." },
        { status: 409 }
      );
    }

    if (challenge.purpose === "kelo_social_login") {
      const freshSession = await createFreshLoginSession(challenge);
      const consumed = await consumeChallenge(id);

      if (!consumed) {
        // Un callback/polling concurrent a pu gagner la course entre temps.
        // On renvoie malgré tout la session indépendante déjà créée : elle
        // est valide et le challenge est désormais consommé côté serveur.
        return loginResponse(challenge, freshSession);
      }

      return loginResponse(challenge, freshSession);
    }

    const consumed = await consumeChallenge(id);

    if (!consumed) {
      return NextResponse.json(
        { error: "Challenge déjà consommé." },
        { status: 409 }
      );
    }

    return NextResponse.json({
      status: "approved",
      purpose: challenge.purpose,
      did: challenge.subject_did,
      handle: challenge.subject_handle,
      verified: true,
      clientState: challenge.client_state,
    });
  } catch (error: any) {
    console.error(
      "[Kelo ID integration challenge]",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erreur lors du traitement du challenge Kelo Social.",
        ...(error?.code ? { code: error.code } : {}),
      },
      { status: Number(error?.status) || 500 }
    );
  }
}
