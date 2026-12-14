import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import PendingVerificationStatus from "./PendingVerificationStatus";

export const dynamic = "force-dynamic";
const KELO_ID_LOGO = "https://kelosocial.sirv.com/logoid.png";

export default async function PendingVerificationPage() {
  const session = getSession();
  if (!session) redirect("/login");

  const supabase = getSupabaseAdmin();
  const { data: profile, error } = await supabase
    .from("kelo_id_profiles")
    .select("verification_status")
    .eq("did", session.did)
    .maybeSingle();

  if (error) throw new Error("Impossible de charger le statut de vérification.");
  if (profile?.verification_status === "approved") redirect("/");
  if (profile?.verification_status !== "pending") redirect("/verify");

  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, background: "radial-gradient(circle at top, #f0edff 0, #f7f8fc 48%, #fff 100%)", color: "#191827" }}>
      <section style={{ width: "min(560px, 100%)", padding: "clamp(24px, 5vw, 42px)", borderRadius: 28, background: "rgba(255,255,255,.94)", border: "1px solid #e8e6f3", boxShadow: "0 24px 80px rgba(44,36,100,.10)", textAlign: "center" }}>
        <img src={KELO_ID_LOGO} alt="Kelo ID" width={58} height={58} style={{ borderRadius: 17, objectFit: "cover", margin: "0 auto 20px" }} />
        <PendingVerificationStatus />
        <h1 style={{ fontSize: "clamp(26px, 5vw, 34px)", letterSpacing: "-.035em", lineHeight: 1.15, margin: "22px 0 12px" }}>Votre vérification continue</h1>
        <p style={{ color: "#66677a", lineHeight: 1.7, margin: "0 auto", maxWidth: 430 }}>Vos informations ont bien été soumises. Votre dossier attend son examen et peut nécessiter une vérification humaine. Merci de patienter.</p>
        <div style={{ margin: "24px 0", padding: "16px 18px", borderRadius: 16, background: "#f6f4ff", border: "1px solid #e8e1ff", color: "#4f477e", lineHeight: 1.6 }}>
          <strong>Vous pouvez sortir de cette page.</strong><br />Revenez plus tard : votre dossier reste en cours de vérification.
        </div>
        <p style={{ color: "#77798a", fontSize: 13, lineHeight: 1.6, marginBottom: 22 }}>Cette page actualise automatiquement le statut environ toutes les 20 secondes. Si votre vérification est terminée, vous serez redirigé automatiquement.</p>
        <a href="/" className="btn primary" style={{ display: "inline-flex", justifyContent: "center", alignItems: "center", minHeight: 46, padding: "0 24px", textDecoration: "none" }}>Retour à Kelo ID</a>
      </section>
    </main>
  );
}
