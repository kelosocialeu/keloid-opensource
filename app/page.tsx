import Link from "next/link";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import styles from "./home.module.css";

export const dynamic = "force-dynamic";

function statusLabel(status?: string) {
  if (status === "approved") return "Compte vérifié";
  if (status === "pending") return "Demande en attente";
  return "Vérification requise";
}

function PublicHome() {
  return (
    <main className="landing-page">
      <header className="landing-nav">
        <Link href="/" className="landing-brand"><span>Identity</span></Link>
        <Link href="/login" className="btn primary">Connexion</Link>
      </header>
      <section className="landing-hero">
        <div className="landing-hero-copy">
          <p className="eyebrow dark">Identité numérique ouverte</p>
          <h1>Vérifiez votre identité. Gardez le contrôle.</h1>
          <p className="landing-lead">Une application open source de vérification d’identité et de connexion AT Protocol. Configurez votre propre infrastructure et vos propres services.</p>
          <div className="actions landing-actions"><Link href="/login" className="btn primary">Se connecter</Link></div>
        </div>
        <div className="landing-visual" aria-hidden="true"><div className="identity-card"><div><strong>Identity</strong><span>Identité vérifiée</span></div><div className="identity-lines"><i/><i/><i/></div><div className="identity-check">✓</div></div></div>
      </section>
      <section className="landing-section">
        <p className="eyebrow dark">Fonctionnalités</p><h2>Une vérification adaptée à votre situation</h2>
        <div className="landing-cards">
          <article className="card"><span className="landing-number">01</span><h3>Personnes</h3><p className="muted">Méthodes de vérification manuelles et électroniques selon les modules configurés.</p></article>
          <article className="card"><span className="landing-number">02</span><h3>Organisations</h3><p className="muted">Parcours de vérification pour les organisations, selon la configuration de l’instance.</p></article>
          <article className="card"><span className="landing-number">03</span><h3>AT Protocol</h3><p className="muted">Connexion avec un compte AT Protocol et gestion d’une session sécurisée.</p></article>
        </div>
      </section>
      <footer className="landing-footer"><p>Projet open source indépendant. Configurez vos propres services.</p></footer>
    </main>
  );
}

export default async function HomePage() {
  const session = getSession();
  if (!session) return <PublicHome />;

  const supabase = getSupabaseAdmin();
  const { data: profile } = await supabase.from("kelo_id_profiles")
    .select("verification_status, verified_at, kelo_social_linked_at, verification_source")
    .eq("did", session.did).maybeSingle();
  const status = profile?.verification_status || "not_started";

  return (
    <main className="dashboard-page dashboard-page-v2">
      <header className="dashboard-header dashboard-header-v2">
        <div className="dashboard-identity"><div><p className="eyebrow dark">Identity</p><p className="account-handle">@{session.handle}</p></div></div>
        <form action="/api/auth/logout" method="post"><button className="btn secondary" type="submit">Déconnexion</button></form>
      </header>
      <section className="dashboard-overview">
        <div><span className={`status ${status}`}>{statusLabel(status)}</span><h1>{status === "approved" ? "Votre identité est prête." : "Votre identité numérique"}</h1><p>Votre statut est associé à votre DID AT Protocol.</p></div>
        <div className="dashboard-overview-mark"><span>✓</span></div>
      </section>
      <div className="dashboard-grid dashboard-grid-v2">
        {status === "pending" && <section className="card dashboard-main-card"><span className="status pending">Demande en attente</span><h2>Votre dossier est en cours d’examen</h2><p className="muted">Votre demande sera mise à jour lorsque la vérification sera terminée.</p></section>}
        {(status === "not_started" || status === "rejected") && <section className="card dashboard-main-card"><h2>Commencer la vérification</h2><p className="muted">Choisissez une méthode de vérification disponible.</p><Link href="/verify" className="btn primary">Commencer</Link></section>}
        {status === "approved" && <>
          <section className="card dashboard-main-card dashboard-qr-card"><div className="dashboard-card-icon">⌗</div><div><p className="dashboard-card-kicker">Connexion rapide</p><h2>Connexion par QR code</h2><p className="muted">Scannez un QR code compatible pour autoriser une connexion.</p></div><Link href="/scan" className="btn primary full">Scanner un QR code</Link></section>
          <section className="card dashboard-side-card"><div className="dashboard-card-icon small">✓</div><h2>Statut vérifié</h2><p className="success-panel">Votre compte est vérifié sur cette instance.</p></section>
        </>}
      </div>
    </main>
  );
}
