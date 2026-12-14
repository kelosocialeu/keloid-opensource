import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

function clean(value: unknown, max = 8000) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function validateP256PublicKey(publicKeyPem: string) {
  const key = crypto.createPublicKey(publicKeyPem);
  if (key.asymmetricKeyType !== "ec") {
    throw new Error("La clé NFC doit être une clé elliptique P-256.");
  }

  const details = key.asymmetricKeyDetails as { namedCurve?: string } | undefined;
  if (details?.namedCurve && details.namedCurve !== "prime256v1") {
    throw new Error("La clé NFC doit utiliser la courbe P-256.");
  }

  return key.export({ type: "spki", format: "pem" }).toString();
}

export async function POST(request: Request) {
  const session = getSession();
  if (!session) {
    return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const keyId = clean(body?.keyId, 200);
    const algorithm = clean(body?.algorithm, 20);
    const publicKeyPem = clean(body?.publicKeyPem, 8000);
    const platform = clean(body?.platform, 40) || "android";
    const deviceLabel = clean(body?.deviceLabel, 200) || null;

    if (!keyId || algorithm !== "ES256" || !publicKeyPem) {
      return NextResponse.json({ error: "Clé NFC invalide ou incomplète." }, { status: 400 });
    }

    const normalizedPem = validateP256PublicKey(publicKeyPem);
    const supabase = getSupabaseAdmin();

    const { error } = await supabase
      .from("kelo_id_nfc_device_keys")
      .upsert(
        {
          subject_did: session.did,
          key_id: keyId,
          algorithm: "ES256",
          public_key_pem: normalizedPem,
          platform,
          device_label: deviceLabel,
          revoked_at: null,
        },
        { onConflict: "subject_did,key_id" }
      );

    if (error) throw error;

    return NextResponse.json({ success: true, keyId });
  } catch (error) {
    console.error("[verification/nfc/device-key]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Impossible d’enregistrer la clé NFC." },
      { status: 500 }
    );
  }
}
