import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { isAtLeastAge, KELO_ID_MINIMUM_AGE } from "@/lib/age";

export const runtime = "nodejs";

interface NfcProofPayload {
  version: 1;
  subjectDid: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  issuerCountry: string;
  documentAuthentic: boolean;
  chipAuthenticated: boolean;
  issuerTrusted: boolean;
  trustDiagnostic?: string | null;
  accessControl?: "pin" | "can" | "mrz" | "pace" | "bac" | "none";
  readAt: string;
}

function createCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(12);
  const raw = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

function normalizeName(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

function normalizeNameTokens(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/</g, " ").replace(/[^a-zA-Z0-9]+/g, " ").trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function firstNamesMatch(input: string, cardValue: string) {
  const inputTokens = normalizeNameTokens(input);
  const cardTokens = normalizeNameTokens(cardValue);
  if (!inputTokens.length || !cardTokens.length || inputTokens.length > cardTokens.length) return false;
  return inputTokens.every((token, index) => token === cardTokens[index]);
}

function cleanString(value: unknown, max = 200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function parseProofPayload(value: string): NfcProofPayload {
  const parsed = JSON.parse(value) as Partial<NfcProofPayload>;
  if (
    parsed.version !== 1 ||
    typeof parsed.subjectDid !== "string" ||
    typeof parsed.firstName !== "string" ||
    typeof parsed.lastName !== "string" ||
    typeof parsed.birthDate !== "string" ||
    typeof parsed.issuerCountry !== "string" ||
    parsed.documentAuthentic !== true ||
    parsed.chipAuthenticated !== true ||
    typeof parsed.issuerTrusted !== "boolean" ||
    typeof parsed.readAt !== "string"
  ) throw new Error("Preuve NFC invalide ou incomplète.");
  return parsed as NfcProofPayload;
}

export async function POST(request: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  try {
    const body = await request.json();
    const firstName = cleanString(body?.firstName, 100);
    const lastName = cleanString(body?.lastName, 100);
    const birthDate = cleanString(body?.birthDate, 20);
    const payload = cleanString(body?.proof?.payload, 12000);
    const signature = cleanString(body?.proof?.signature, 4000);
    const algorithm = cleanString(body?.proof?.algorithm, 40);
    const keyId = cleanString(body?.proof?.keyId, 200);

    if (!firstName || !lastName || !birthDate || !payload || !signature || !keyId) return NextResponse.json({ error: "Informations NFC obligatoires manquantes." }, { status: 400 });
    if (!isAtLeastAge(birthDate)) return NextResponse.json({ error: `Kelo ID et Kelo Social sont réservés aux personnes âgées d'au moins ${KELO_ID_MINIMUM_AGE} ans.` }, { status: 403 });
    if (algorithm !== "ES256") return NextResponse.json({ error: "Algorithme de preuve NFC non pris en charge." }, { status: 400 });

    const supabase = getSupabaseAdmin();
    const { data: deviceKey, error: keyError } = await supabase.from("kelo_id_nfc_device_keys").select("public_key_pem, algorithm, revoked_at").eq("subject_did", session.did).eq("key_id", keyId).maybeSingle();
    if (keyError) throw keyError;
    if (!deviceKey || deviceKey.revoked_at || deviceKey.algorithm !== "ES256") return NextResponse.json({ error: "Clé de sécurité NFC inconnue ou révoquée." }, { status: 403 });

    const validSignature = crypto.verify("sha256", Buffer.from(payload, "utf8"), deviceKey.public_key_pem, Buffer.from(signature, "base64"));
    if (!validSignature) return NextResponse.json({ error: "La preuve cryptographique NFC est invalide." }, { status: 403 });

    const card = parseProofPayload(payload);
    if (card.subjectDid.trim().toLowerCase() !== session.did.trim().toLowerCase()) return NextResponse.json({ error: "Cette lecture NFC n’appartient pas au compte connecté." }, { status: 403 });
    if (!isAtLeastAge(card.birthDate)) return NextResponse.json({ error: `Le document confirme que le titulaire n'a pas encore ${KELO_ID_MINIMUM_AGE} ans.` }, { status: 403 });

    const readAt = Date.parse(card.readAt);
    if (!Number.isFinite(readAt) || Math.abs(Date.now() - readAt) > 2 * 60 * 1000) return NextResponse.json({ error: "La lecture NFC a expiré. Repassez votre document." }, { status: 400 });

    const firstNameMatches = firstNamesMatch(firstName, card.firstName);
    const lastNameMatches = normalizeName(lastName) === normalizeName(card.lastName);
    const birthDateMatches = birthDate === card.birthDate;
    if (!(firstNameMatches && lastNameMatches && birthDateMatches)) {
      const mismatchFields: string[] = [];
      if (!firstNameMatches) mismatchFields.push("prénom");
      if (!lastNameMatches) mismatchFields.push("nom");
      if (!birthDateMatches) mismatchFields.push("date de naissance");
      return NextResponse.json({ success: false, verified: false, error: `Les données NFC ont été lues, mais ${mismatchFields.join(", ")} ${mismatchFields.length > 1 ? "ne correspondent" : "ne correspond"} pas aux informations saisies.`, mismatchFields, issuerCountry: card.issuerCountry }, { status: 422 });
    }

    if (!card.issuerTrusted) {
      const diagnostic = typeof card.trustDiagnostic === "string" ? card.trustDiagnostic.slice(0, 500) : "Aucun diagnostic disponible.";
      return NextResponse.json({ success: false, verified: false, nfcReadSuccessful: true, documentIntegrityVerified: true, error: `Lecture NFC réussie et données correspondantes. Validation CSCA non aboutie. Diagnostic : ${diagnostic}`, issuerCountry: card.issuerCountry, accessControl: card.accessControl || "none" }, { status: 422 });
    }

    const { data: currentProfile, error: profileReadError } = await supabase.from("kelo_id_profiles").select("verification_status").eq("did", session.did).maybeSingle();
    if (profileReadError) throw profileReadError;
    if (currentProfile?.verification_status === "approved") return NextResponse.json({ error: "Votre compte est déjà vérifié." }, { status: 409 });

    const requestId = crypto.randomUUID();
    const reviewedAt = new Date().toISOString();
    const { error: requestError } = await supabase.from("kelo_id_verification_requests").insert({
      id: requestId,
      subject_did: session.did,
      subject_handle: session.handle,
      status: "approved",
      method: "nfc_identity",
      first_name: firstName,
      last_name: lastName,
      birth_date: birthDate,
      nationality: card.issuerCountry,
      liveness_challenge: null,
      consented_at: reviewedAt,
      reviewed_at: reviewedAt,
    });
    if (requestError) throw requestError;

    const { error: profileUpsertError } = await supabase.from("kelo_id_profiles").upsert({ did: session.did, handle: session.handle, verification_status: "approved", current_request_id: requestId, verified_at: reviewedAt }, { onConflict: "did" });
    if (profileUpsertError) throw profileUpsertError;

    await supabase.from("kelo_id_nfc_device_keys").update({ last_used_at: reviewedAt }).eq("subject_did", session.did).eq("key_id", keyId);
    await supabase.from("kelo_id_link_tokens").delete().eq("subject_did", session.did).is("used_at", null);
    const { error: tokenError } = await supabase.from("kelo_id_link_tokens").insert({ subject_did: session.did, code: createCode(), purpose: "kelo_social_verification", expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() });
    if (tokenError) console.error("[verification/nfc] Création du code Kelo Social impossible :", tokenError);

    await supabase.from("kelo_id_audit_logs").insert({ actor_did: session.did, action: "nfc_verification_approved", target_did: session.did, request_id: requestId, metadata: { minimumAge: KELO_ID_MINIMUM_AGE } });
    return NextResponse.json({ success: true, verified: true, requestId, issuerCountry: card.issuerCountry, accessControl: card.accessControl || "none" });
  } catch (error) {
    console.error("[verification/nfc/complete]", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "La vérification NFC a échoué." }, { status: 500 });
  }
}
