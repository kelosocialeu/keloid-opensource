import { redirect } from "next/navigation";

import KeloSocialAuthorizeClient from "@/components/authorize/KeloSocialAuthorizeClient";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

function validateReturnTo(value: string): string {
  const configuredOrigin = (process.env.KELO_SOCIAL_URL || "https://kelosocial.eu").replace(/\/$/, "");
  const allowedOrigins = new Set([
    configuredOrigin,
    "https://kelosocial.eu",
    "https://www.kelosocial.eu",
  ]);

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Adresse de retour Kelo Social invalide.");
  }

  if (!allowedOrigins.has(url.origin)) {
    throw new Error("Adresse de retour non autorisée.");
  }

  if (url.pathname !== "/kelo-id/callback") {
    throw new Error("Page de retour Kelo Social invalide.");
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
        <img
          src="https://kelosocial.sirv.com/logoid.png"
          alt="Kelo ID"
          style={{ width: 88, height: 88, objectFit: "contain", marginBottom: 16 }}
        />
        <p className="eyebrow">Kelo ID</p>
        <h1>Connexion à Kelo Social</h1>
        <p>
          Autorisez la connexion sur cet appareil. Votre mot de passe n’est jamais transmis à Kelo Social.
        </p>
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
