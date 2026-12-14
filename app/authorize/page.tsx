import { redirect } from "next/navigation";

import KeloSocialAuthorizeClient from "@/components/authorize/KeloSocialAuthorizeClient";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

function validateReturnTo(value: string): string {
  const configuredOrigin = (process.env.KELO_SOCIAL_URL || "").replace(/\/$/, "");
  if (!configuredOrigin) throw new Error("External integration is not configured on this instance.");
  const allowedOrigins = new Set([configuredOrigin]);

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Adresse de retour externe invalide.");
  }

  if (!allowedOrigins.has(url.origin)) {
    throw new Error("Adresse de retour non autorisée.");
  }

  if (url.pathname !== "/kelo-id/callback") {
    throw new Error("Page de retour externe invalide.");
  }

  return url.toString();
}

export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<{ challenge?: string; returnTo?: string }>;
}) {
  const params = await searchParams;
  const challenge = String(params.challenge || "").trim();
  const rawReturnTo = String(params.returnTo || "").trim();

  if (!challenge || !rawReturnTo) {
    redirect("/");
  }

  let returnTo: string;
  try {
    returnTo = validateReturnTo(rawReturnTo);
  } catch {
    redirect("/");
  }

  const session = getSession();
  let verified = false;

  if (session) {
    const supabase = getSupabaseAdmin();
    const { data: profile } = await supabase
      .from("kelo_id_profiles")
      .select("verification_status")
      .eq("did", session.did)
      .maybeSingle();

    verified = profile?.verification_status === "approved";
  }

  return (
    <main className="content grid">
      <section className="hero">
        <p className="eyebrow">Identity · Open source</p>
        <h1>Autoriser une connexion externe</h1>
        <p>Autorisez la connexion sur cet appareil. Votre mot de passe AT Protocol n’est jamais transmis au service externe.</p>
      </section>

      <KeloSocialAuthorizeClient
        challenge={challenge}
        returnTo={returnTo}
        signedIn={!!session}
        verified={verified}
        handle={session?.handle}
      />
    </main>
  );
}
