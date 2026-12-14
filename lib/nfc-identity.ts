export interface NfcIdentityAvailability {
  supported: boolean;
  enabled: boolean;
  platform?: "android" | "ios" | string;
  secureIdentityReader: boolean;
  webNfcAvailable: boolean;
  deviceCandidate: boolean;
  source: "native" | "web-nfc" | "android-candidate" | "none";
}

export interface NfcIdentityReadRequest {
  firstName: string;
  lastName: string;
  birthDate: string;
  issuerCountry: string;
  documentNumber: string;
  expiryDate: string;
  /** Card Access Number éventuel pour les documents PACE compatibles. */
  can?: string;
}

interface NfcNativeIdentityReadRequest extends NfcIdentityReadRequest {
  subjectDid: string;
}

export interface NfcDeviceSigningKey {
  keyId: string;
  publicKeyPem: string;
  algorithm: "ES256";
  platform?: string;
  deviceLabel?: string;
}

export interface NfcIdentitySignedProof {
  payload: string;
  signature: string;
  algorithm: "ES256";
  keyId: string;
}

export interface KeloIdNfcBridge {
  getAvailability(): Promise<{
    supported: boolean;
    enabled: boolean;
    platform?: "android" | "ios" | string;
  }>;
  getDeviceSigningKey(): Promise<NfcDeviceSigningKey>;
  readIdentityCard(request: NfcNativeIdentityReadRequest): Promise<NfcIdentitySignedProof>;
}

declare global {
  interface Window {
    KeloIdNfc?: KeloIdNfcBridge;
    NDEFReader?: new () => unknown;
  }
}

function detectPlatform(): string | undefined {
  if (typeof navigator === "undefined") return undefined;
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("android")) return "android";
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  return undefined;
}

export async function getNfcIdentityAvailability(): Promise<NfcIdentityAvailability> {
  if (typeof window === "undefined") {
    return { supported: false, enabled: false, secureIdentityReader: false, webNfcAvailable: false, deviceCandidate: false, source: "none" };
  }

  const webNfcAvailable = typeof window.NDEFReader === "function";
  const platform = detectPlatform();
  const deviceCandidate = platform === "android";

  if (window.KeloIdNfc) {
    try {
      const result = await window.KeloIdNfc.getAvailability();
      return {
        supported: Boolean(result?.supported),
        enabled: Boolean(result?.enabled),
        platform: result?.platform || platform,
        secureIdentityReader: Boolean(result?.supported),
        webNfcAvailable,
        deviceCandidate: true,
        source: "native",
      };
    } catch {}
  }

  if (webNfcAvailable) {
    return { supported: true, enabled: true, platform, secureIdentityReader: false, webNfcAvailable: true, deviceCandidate: true, source: "web-nfc" };
  }

  if (deviceCandidate) {
    return { supported: false, enabled: false, platform, secureIdentityReader: false, webNfcAvailable: false, deviceCandidate: true, source: "android-candidate" };
  }

  return { supported: false, enabled: false, platform, secureIdentityReader: false, webNfcAvailable: false, deviceCandidate: false, source: "none" };
}

export async function registerNfcDeviceSigningKey(): Promise<NfcDeviceSigningKey> {
  if (typeof window === "undefined" || !window.KeloIdNfc) {
    throw new Error("Le lecteur sécurisé Kelo ID n’est pas installé. Ouvrez cette page dans l’application Kelo ID.");
  }

  const key = await window.KeloIdNfc.getDeviceSigningKey();
  if (!key?.keyId || !key?.publicKeyPem || key.algorithm !== "ES256") {
    throw new Error("La clé de sécurité NFC de cet appareil est invalide.");
  }

  const response = await fetch("/api/verification/nfc/device-key", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(key),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Impossible d’enregistrer la clé NFC de cet appareil.");
  return key;
}

export async function readIdentityCardWithNfc(request: NfcIdentityReadRequest): Promise<NfcIdentitySignedProof> {
  if (typeof window === "undefined" || !window.KeloIdNfc) {
    throw new Error("La lecture sécurisée nécessite l’application Kelo ID avec son module NFC natif.");
  }

  const sessionResponse = await fetch("/api/verification/nfc/session", { method: "GET", cache: "no-store" });
  const session = await sessionResponse.json();
  if (!sessionResponse.ok || typeof session?.did !== "string") {
    throw new Error(session?.error || "Impossible de confirmer la session Kelo ID.");
  }

  return window.KeloIdNfc.readIdentityCard({
    ...request,
    issuerCountry: request.issuerCountry.trim().toUpperCase(),
    documentNumber: request.documentNumber.trim().toUpperCase(),
    can: request.can?.trim() || undefined,
    subjectDid: session.did,
  });
}
