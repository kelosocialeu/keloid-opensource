import { getSupabaseAdmin } from "@/lib/supabase";

/** Supprime les photos/vidéos d'une demande après une décision finale. */
export async function deleteVerificationFiles(requestId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const bucket = process.env.IDENTITY_FILES_BUCKET || "kelo-id-private";
  const { data, error } = await supabase
    .from("kelo_id_verification_files")
    .select("storage_path")
    .eq("request_id", requestId);

  if (error) throw error;
  const paths = (data || []).map((file) => file.storage_path).filter(Boolean);

  if (paths.length) {
    const { error: storageError } = await supabase.storage.from(bucket).remove(paths);
    if (storageError) throw storageError;
  }

  // L'historique de la décision reste en base, mais aucune référence
  // permettant de retrouver les documents/vidéos n'est conservée.
  const { error: deleteMetadataError } = await supabase
    .from("kelo_id_verification_files")
    .delete()
    .eq("request_id", requestId);

  if (deleteMetadataError) throw deleteMetadataError;
}
