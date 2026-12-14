import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { isAtLeastAge, KELO_ID_MINIMUM_AGE } from "@/lib/age";
import { deleteVerificationFiles } from "@/lib/verification-cleanup";

export const runtime = "nodejs";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const METHODS = new Set(["personal_video", "identity_card_video", "automatic_document_video"]);

function clean(value: FormDataEntryValue | null, max = 200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function mime(value: string) {
  return value.split(";", 1)[0].trim().toLowerCase();
}

function validateFile(file: File, type: "image" | "video") {
  const normalized = mime(file.type);
  const allowed = type === "image" ? IMAGE_TYPES : VIDEO_TYPES;
  const maximum = type === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  if (!allowed.has(normalized) || file.size <= 0 || file.size > maximum) {
    throw new Error(type === "image" ? "Image invalide, non prise en charge ou trop volumineuse." : "Vidéo invalide, non prise en charge ou trop volumineuse.");
  }
  return normalized;
}

function extension(type: string) {
  return ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" } as Record<string, string>)[type] || "bin";
}

function finiteNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : null;
}

function parseAutomaticEvidence(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value.slice(0, 12000)) as Record<string, any>;
    const face = parsed.faceComparison && typeof parsed.faceComparison === "object" ? parsed.faceComparison : null;
    const allowedOutcomes = new Set(["strong_match", "manual_review", "retry", "unavailable"]);
    return {
      ocrCompleted: parsed.ocrCompleted === true,
      ocrNameMatch: parsed.ocrNameMatch === true,
      ocrBirthDateMatch: parsed.ocrBirthDateMatch === true,
      faceDetected: parsed.faceDetected === true,
      livenessPassed: parsed.livenessPassed === true,
      passedChallenges: Array.isArray(parsed.passedChallenges)
        ? parsed.passedChallenges.filter((item: unknown): item is string => typeof item === "string").slice(0, 8)
        : [],
      faceComparison: face
        ? {
            outcome: allowedOutcomes.has(String(face.outcome)) ? String(face.outcome) : "unavailable",
            similarity: finiteNumber(face.similarity),
            documentFaceDetected: face.documentFaceDetected === true,
            videoFramesWithFace: Number.isFinite(face.videoFramesWithFace) ? Math.max(0, Math.min(8, Number(face.videoFramesWithFace))) : 0,
            antiSpoofScore: finiteNumber(face.antiSpoofScore),
            livenessScore: finiteNumber(face.livenessScore),
          }
        : null,
    };
  } catch {
    return null;
  }
}

async function upload(requestId: string, kind: string, file: File, contentType: string) {
  const supabase = getSupabaseAdmin();
  const bucket = process.env.IDENTITY_FILES_BUCKET || "kelo-id-private";
  const path = `${requestId}/${kind}-${crypto.randomUUID()}.${extension(contentType)}`;
  const { error } = await supabase.storage.from(bucket).upload(path, Buffer.from(await file.arrayBuffer()), { contentType, upsert: false });
  if (error) throw new Error(`Envoi du fichier impossible : ${error.message}`);
  return { path, kind, mimeType: contentType, sizeBytes: file.size };
}

async function cleanup(paths: string[]) {
  if (!paths.length) return;
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.storage.from(process.env.IDENTITY_FILES_BUCKET || "kelo-id-private").remove(paths);
  if (error) console.error("[verification/submit] Nettoyage Storage impossible :", error);
}

function createCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(12);
  const raw = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export async function POST(request: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const uploadedPaths: string[] = [];
  try {
    const form = await request.formData();
    const method = clean(form.get("method"), 40);
    const firstName = clean(form.get("firstName"), 100);
    const lastName = clean(form.get("lastName"), 100);
    const birthDate = clean(form.get("birthDate"), 20);
    const nationality = clean(form.get("nationality"), 100);
    const livenessChallenge = clean(form.get("livenessChallenge"), 1000);
    const automaticEvidence = method === "automatic_document_video" ? parseAutomaticEvidence(form.get("automaticEvidence")) : null;

    if (!METHODS.has(method)) return NextResponse.json({ error: "Méthode invalide." }, { status: 400 });
    if (!birthDate || !nationality || !livenessChallenge || form.get("consent") !== "yes") {
      return NextResponse.json({ error: "Informations obligatoires manquantes." }, { status: 400 });
    }
    if (!isAtLeastAge(birthDate)) {
      return NextResponse.json({ error: `Kelo ID et Kelo Social sont réservés aux personnes âgées d'au moins ${KELO_ID_MINIMUM_AGE} ans.` }, { status: 403 });
    }
    if (["personal_video", "automatic_document_video"].includes(method) && (!firstName || !lastName)) {
      return NextResponse.json({ error: "Le nom et le prénom sont obligatoires." }, { status: 400 });
    }

    const video = form.get("livenessVideo");
    if (!(video instanceof File)) return NextResponse.json({ error: "Vidéo obligatoire." }, { status: 400 });
    const videoMime = validateFile(video, "video");

    const needsDocument = method === "identity_card_video" || method === "automatic_document_video";
    let front: File | null = null;
    let back: File | null = null;
    let frontMime = "";
    let backMime = "";
    if (needsDocument) {
      const f = form.get("idFront");
      const b = form.get("idBack");
      if (!(f instanceof File) || !(b instanceof File)) return NextResponse.json({ error: "Le recto et le verso du document sont obligatoires." }, { status: 400 });
      front = f;
      back = b;
      frontMime = validateFile(f, "image");
      backMime = validateFile(b, "image");
    }

    const supabase = getSupabaseAdmin();
    const { data: currentProfile, error: profileReadError } = await supabase.from("kelo_id_profiles").select("verification_status").eq("did", session.did).maybeSingle();
    if (profileReadError) throw profileReadError;
    if (["pending", "approved"].includes(currentProfile?.verification_status || "")) {
      return NextResponse.json({ error: "Une demande est déjà active ou votre compte est déjà vérifié." }, { status: 409 });
    }

    const { error: profileUpsertError } = await supabase.from("kelo_id_profiles").upsert({
      did: session.did,
      handle: session.handle,
      verification_status: currentProfile?.verification_status === "rejected" ? "rejected" : "not_started",
    }, { onConflict: "did" });
    if (profileUpsertError) throw profileUpsertError;

    const requestId = crypto.randomUUID();
    const files = [await upload(requestId, "liveness_video", video, videoMime)];
    uploadedPaths.push(files[0].path);
    if (front && back) {
      const a = await upload(requestId, "id_front", front, frontMime);
      const z = await upload(requestId, "id_back", back, backMime);
      files.push(a, z);
      uploadedPaths.push(a.path, z.path);
    }

    const { error: requestError } = await supabase.from("kelo_id_verification_requests").insert({
      id: requestId,
      subject_did: session.did,
      subject_handle: session.handle,
      status: "pending",
      method,
      first_name: firstName || null,
      last_name: lastName || null,
      birth_date: birthDate,
      nationality,
      liveness_challenge: livenessChallenge,
      consented_at: new Date().toISOString(),
    });
    if (requestError) throw requestError;

    const { error: filesError } = await supabase.from("kelo_id_verification_files").insert(files.map((item) => ({
      request_id: requestId,
      storage_path: item.path,
      file_kind: item.kind,
      mime_type: item.mimeType,
      size_bytes: item.sizeBytes,
    })));
    if (filesError) throw filesError;

    const strongAutomaticDecision = Boolean(
      method === "automatic_document_video" &&
      automaticEvidence?.ocrCompleted &&
      automaticEvidence.ocrNameMatch &&
      automaticEvidence.ocrBirthDateMatch &&
      automaticEvidence.faceDetected &&
      automaticEvidence.livenessPassed &&
      automaticEvidence.faceComparison?.outcome === "strong_match" &&
      (automaticEvidence.faceComparison.similarity ?? 0) >= 0.68 &&
      (automaticEvidence.faceComparison.antiSpoofScore ?? 0) >= 0.6 &&
      (automaticEvidence.faceComparison.livenessScore ?? 0) >= 0.6 &&
      automaticEvidence.faceComparison.videoFramesWithFace >= 3
    );

    if (method === "automatic_document_video" && strongAutomaticDecision) {
      const now = new Date().toISOString();
      await supabase.from("kelo_id_verification_requests").update({
        status: "approved",
        reviewed_at: now,
        reviewed_by_did: null,
      }).eq("id", requestId).eq("status", "pending");

      await supabase.from("kelo_id_profiles").update({
        handle: session.handle,
        verification_status: "approved",
        current_request_id: requestId,
        verified_at: now,
      }).eq("did", session.did);

      await supabase.from("kelo_id_link_tokens").delete().eq("subject_did", session.did).is("used_at", null);
      await supabase.from("kelo_id_link_tokens").insert({
        subject_did: session.did,
        code: createCode(),
        purpose: "kelo_social_verification",
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });

      await supabase.from("kelo_id_audit_logs").insert({
        actor_did: session.did,
        action: "automatic_verification_approved",
        target_did: session.did,
        request_id: requestId,
        metadata: { automatic: true, decision: "approved" },
      });

      await deleteVerificationFiles(requestId);

      return NextResponse.json({
        success: true,
        requestId,
        mode: "automatic",
        verified: true,
        status: "approved",
        filesDeleted: true,
      });
    }

    await supabase.from("kelo_id_profiles").update({
      handle: session.handle,
      verification_status: "pending",
      current_request_id: requestId,
    }).eq("did", session.did);

    await supabase.from("kelo_id_audit_logs").insert({
      actor_did: session.did,
      action: method === "automatic_document_video" ? "automatic_verification_manual_review" : "verification_submitted",
      target_did: session.did,
      request_id: requestId,
      metadata: method === "automatic_document_video"
        ? { automatic: true, fallback: "admin", reason: automaticEvidence?.faceComparison?.outcome || "insufficient_evidence" }
        : {},
    });

    return NextResponse.json({
      success: true,
      requestId,
      mode: method === "automatic_document_video" ? "automatic_fallback_admin" : "manual",
      verified: false,
      status: "pending",
      fallbackToAdmin: method === "automatic_document_video",
      filesDeleted: false,
    });
  } catch (error) {
    await cleanup(uploadedPaths);
    console.error("[verification/submit]", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Envoi impossible." }, { status: 500 });
  }
}
