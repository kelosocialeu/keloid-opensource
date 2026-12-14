import crypto from "crypto";
import { cookies } from "next/headers";

// Next.js 15 retains synchronous cookies() compatibility. Keep this isolated in one helper.
type LegacyCookieStore = {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options?: Record<string, unknown>): void;
};

function legacyCookieStore(): LegacyCookieStore {
  return cookies() as unknown as LegacyCookieStore;
}

export interface KeloIdSession {
  did: string;
  handle: string;
  accessJwt: string;
  refreshJwt: string;
  pdsUrl: string;
}

const COOKIE_NAME = "keloid_session";

function getKey(): Buffer {
  const secret = process.env.SESSION_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET doit contenir au moins 32 caractères.");
  }

  return crypto.createHash("sha256").update(secret).digest();
}

function encrypt(value: KeloIdSession): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

function decrypt(value: string): KeloIdSession | null {
  try {
    const data = Buffer.from(value, "base64url");
    const iv = data.subarray(0, 12);
    const tag = data.subarray(12, 28);
    const encrypted = data.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]).toString("utf8");

    return JSON.parse(decrypted) as KeloIdSession;
  } catch {
    return null;
  }
}

export function setSessionCookie(session: KeloIdSession): void {
  legacyCookieStore().set(COOKIE_NAME, encrypt(session), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function clearSessionCookie(): void {
  legacyCookieStore().set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function getSession(): KeloIdSession | null {
  const value = legacyCookieStore().get(COOKIE_NAME)?.value;
  return value ? decrypt(value) : null;
}

export function isAdminDid(did: string): boolean {
  return (process.env.ADMIN_DIDS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .includes(did.trim().toLowerCase());
}
