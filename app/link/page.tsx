import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function LinkPage() {
  const session = getSession();
  if (!session) redirect("/login");

  const supabase = getSupabaseAdmin();
  const { data: profile } = await supabase
    .from("kelo_id_profiles")
    .select("verification_status, kelo_social_linked_at")
    .eq("did", session.did)
    .maybeSingle();

  if (profile?.verification_status !== "approved") redirect("/");

  const { data: token } = await supabase
    .from("kelo_id_link_tokens")
    .select("code, expires_at")
    .eq("subject_did", session.did)
    .eq("purpose", "kelo_social_verification")
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (
    <main className="content grid">
      <section className="hero">
        <h1>Lier Kelo Social</h1>
        <p>Cette étape ne se fait qu’une seule fois. Après la liaison, votre DID restera vérifié sur tous vos appareils.</p>
      </section>

      {profile?.kelo_social_linked_at ? (
        <section className="card">
          <span className="status approved">Déjà lié</span>
          <h2>Kelo Social est débloqué</h2>
          <p className="success">Vous n’avez plus besoin de code ni de QR.</p>
        </section>
      ) : token ? (
        <section className="card grid">
          <h2>Votre code à usage unique</h2>
          <p className="muted">Saisissez ce code dans Kelo Social. Il sera invalidé immédiatement après utilisation.</p>
          <div className="code">{token.code}</div>
          <p className="muted">Valable jusqu’au {new Date(token.expires_at).toLocaleDateString("fr-BE")}.</p>
        </section>
      ) : (
        <section className="card grid">
          <h2>Aucun code actif</h2>
          <form action="/api/link/code/create" method="post">
            <button className="btn primary" type="submit">Générer un nouveau code</button>
          </form>
        </section>
      )}

      <section className="card">
        <h2>Vous avez votre téléphone ?</h2>
        <p className="muted">Vous pouvez aussi scanner le QR affiché par Kelo Social et confirmer « Oui, c’est bien moi ». Le QR et le code sont deux choix séparés.</p>
      </section>
    </main>
  );
}
