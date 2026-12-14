import Link from "next/link";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function AndroidDownloadPage() {
  const supabase = getSupabaseAdmin();
  const { data: release, error } = await supabase
    .from("kelo_id_app_releases")
    .select("id, version_name, storage_path, download_count")
    .eq("platform", "android")
    .eq("is_active", true)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) throw error;

  if (!release) {
    return (
      <main className="content grid">
        <section className="card grid">
          <h1>Application Android indisponible</h1>
          <p className="muted">Aucune version de Kelo ID n’est publiée pour le moment.</p>
          <Link className="btn secondary" href="/">Retour à Kelo ID</Link>
        </section>
      </main>
    );
  }

  await supabase
    .from("kelo_id_app_releases")
    .update({ download_count: Number(release.download_count || 0) + 1 })
    .eq("id", release.id);

  const { data } = supabase.storage.from("kelo-id-releases").getPublicUrl(release.storage_path);

  return (
    <main className="content grid">
      <section className="card grid">
        <p className="eyebrow">Application Android</p>
        <h1>Télécharger Kelo ID {release.version_name}</h1>
        <p className="muted">Votre téléchargement est prêt. Android peut afficher un avertissement Play Protect pour une application distribuée en dehors de Google Play.</p>
        <a className="btn primary full" href={data.publicUrl} download>Télécharger l’APK</a>
        <Link className="btn secondary full" href="/">Retour à Kelo ID</Link>
      </section>
    </main>
  );
}
