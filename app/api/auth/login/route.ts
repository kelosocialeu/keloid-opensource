import { NextResponse } from "next/server";
import { AtpAgent } from "@atproto/api";
import { setSessionCookie } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { decryptSecureData, encryptSecureData } from "@/lib/secure-data";
import {
  createKeloSocialAppPassword,
  createKeloSocialSession,
  type KeloSocialAppPassword,
} from "@/lib/kelo-social-app-password";

interface DidDocumentService {
  id?: string;
  type?: string | string[];
  serviceEndpoint?: string | { uri?: string };
}
interface DidDocument { service?: DidDocumentService[] }

function normalizeIdentifier(value: string) {
  return value.trim().replace(/^@/, "").toLowerCase();
}
function isEmailIdentifier(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function getDidDocumentUrl(did: string) {
  if (did.startsWith("did:plc:")) return `https://plc.directory/${encodeURIComponent(did)}`;
  if (did.startsWith("did:web:")) {
    const parts = did.slice(8).split(":").map(decodeURIComponent);
    const host = parts.shift();
    if (!host) throw Error("DID web invalide.");
    return `https://${host}${parts.length ? `/${parts.map(encodeURIComponent).join("/")}/did.json` : "/.well-known/did.json"}`;
  }
  throw Error("Méthode DID non prise en charge.");
}
function readServiceEndpoint(service: DidDocumentService) {
  return typeof service.serviceEndpoint === "string" ? service.serviceEndpoint : service.serviceEndpoint?.uri || null;
}
function serviceIsPds(service: DidDocumentService) {
  const types = Array.isArray(service.type) ? service.type : [service.type];
  return Boolean(service.id?.endsWith("#atproto_pds") || types.includes("AtprotoPersonalDataServer"));
}

async function resolveDidFromHandle(handle: string) {
  try {
    const response = await fetch(`https://${handle}/.well-known/atproto-did`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (response.ok) {
      const did = (await response.text()).trim();
      if (did.startsWith("did:")) return did;
    }
  } catch {}
  const agent = new AtpAgent({ service: "https://bsky.social" });
  return (await agent.api.com.atproto.identity.resolveHandle({ handle })).data.did;
}

async function resolvePdsFromDid(did: string) {
  const response = await fetch(getDidDocumentUrl(did), { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw Error("Impossible de récupérer le document DID.");
  const document = await response.json() as DidDocument;
  const service = document.service?.find(serviceIsPds);
  const endpoint = service ? readServiceEndpoint(service) : null;
  if (!endpoint || !endpoint.startsWith("https://")) throw Error("Le PDS de ce compte est introuvable.");
  return endpoint.replace(/\/$/, "");
}

async function discoverAccount(handle: string) {
  const did = await resolveDidFromHandle(handle);
  return { did, pdsUrl: await resolvePdsFromDid(did) };
}

function loginServiceForPds(pdsUrl: string) {
  try {
    const hostname = new URL(pdsUrl).hostname.toLowerCase();
    if (hostname === "bsky.social" || hostname.endsWith(".host.bsky.network")) return "https://bsky.social";
  } catch {}
  return pdsUrl;
}

function authFactorRequired(error: any) {
  const code = String(error?.error || error?.response?.data?.error || error?.data?.error || "");
  return code === "AuthFactorTokenRequired" || /auth.?factor|verification code|login code/i.test(String(error?.message || ""));
}

function emailLoginServices() {
  return ["https://pds.kelosocial.eu", "https://eurosky.social", "https://bsky.social"];
}

async function loginWithEmail(identifier: string, password: string, authFactorToken: string) {
  let lastError: any = null;
  for (const service of emailLoginServices()) {
    const agent = new AtpAgent({ service });
    try {
      const response = await agent.login({
        identifier,
        password,
        ...(authFactorToken ? { authFactorToken } : {}),
      } as any);
      const pdsUrl = await resolvePdsFromDid(response.data.did);
      return { response, agent, pdsUrl, loginService: loginServiceForPds(pdsUrl) };
    } catch (error: any) {
      if (authFactorRequired(error)) throw Object.assign(new Error("Un code de connexion a été envoyé à votre adresse e-mail. Saisissez-le pour continuer."), { code: "AUTH_FACTOR_REQUIRED" });
      lastError = error;
    }
  }
  const message = String(lastError?.message || "");
  if (/invalid.*(password|identifier)|authentication required|invalid login/i.test(message)) throw Error("Adresse e-mail ou mot de passe incorrect.");
  throw Error("Aucun compte AT Protocol associé à cette adresse e-mail n’a été trouvé sur les hébergeurs pris en charge.");
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const identifier = normalizeIdentifier(String(body.identifier || ""));
    const password = String(body.password || "");
    const authFactorToken = String(body.authFactorToken || "").trim();
    if (!identifier || !password) return NextResponse.json({ error: "Adresse e-mail/handle et mot de passe obligatoires." }, { status: 400 });

    let response: any;
    let pdsUrl: string;
    let loginService: string;
    let resolvedDid: string;

    if (isEmailIdentifier(identifier)) {
      try {
        const emailLogin = await loginWithEmail(identifier, password, authFactorToken);
        response = emailLogin.response;
        pdsUrl = emailLogin.pdsUrl;
        loginService = emailLogin.loginService;
        resolvedDid = response.data.did;
      } catch (error: any) {
        if (error?.code === "AUTH_FACTOR_REQUIRED") {
          return NextResponse.json({ error: error.message, code: "AUTH_FACTOR_REQUIRED" }, { status: 401 });
        }
        throw error;
      }
    } else {
      const discovered = await discoverAccount(identifier);
      resolvedDid = discovered.did;
      pdsUrl = discovered.pdsUrl;
      loginService = loginServiceForPds(pdsUrl);
      const agent = new AtpAgent({ service: loginService });
      try {
        response = await agent.login({ identifier, password, ...(authFactorToken ? { authFactorToken } : {}) } as any);
      } catch (error: any) {
        if (authFactorRequired(error)) return NextResponse.json({ error: "Un code de connexion a été envoyé à votre adresse e-mail. Saisissez-le pour continuer.", code: "AUTH_FACTOR_REQUIRED" }, { status: 401 });
        throw error;
      }
      if (response.data.did !== resolvedDid) throw Error("Le compte connecté ne correspond pas au handle résolu.");
    }

    const atSession = {
      did: response.data.did,
      handle: response.data.handle,
      accessJwt: response.data.accessJwt,
      refreshJwt: response.data.refreshJwt,
      pdsUrl,
    };
    setSessionCookie(atSession);

    const supabase = getSupabaseAdmin();
    const { data: existingProfile } = await supabase
      .from("kelo_id_profiles")
      .select("verification_status, kelo_social_app_password_encrypted, kelo_social_app_password_created_at")
      .eq("did", response.data.did)
      .maybeSingle();

    let encrypted = existingProfile?.kelo_social_app_password_encrypted || null;
    let createdAt = existingProfile?.kelo_social_app_password_created_at || null;
    let warning: string | null = null;
    let needsFresh = !encrypted;

    if (encrypted) {
      try {
        const existing = decryptSecureData<KeloSocialAppPassword>(encrypted);
        if (!existing?.password) throw Error("Accès Kelo Social enregistré incomplet.");
        const validation = await createKeloSocialSession(loginService, response.data.handle || identifier, existing.password);
        if (validation.did !== response.data.did) throw Error("L’accès Kelo Social enregistré appartient à un autre compte.");
      } catch {
        needsFresh = true;
        encrypted = null;
        createdAt = null;
      }
    }

    if (needsFresh) {
      try {
        const appPassword = await createKeloSocialAppPassword(loginService, response.data.accessJwt);
        const validation = await createKeloSocialSession(loginService, response.data.handle || identifier, appPassword.password);
        if (validation.did !== response.data.did) throw Error("Le nouvel accès Kelo Social ne correspond pas au compte connecté.");
        encrypted = encryptSecureData(appPassword);
        createdAt = appPassword.createdAt;
      } catch (error) {
        warning = error instanceof Error ? error.message : "Impossible de préparer la connexion QR Kelo Social.";
      }
    }

    const profileUpdate = {
      did: response.data.did,
      handle: response.data.handle,
      pds_url: pdsUrl,
      at_session_encrypted: encryptSecureData(atSession),
      at_session_updated_at: new Date().toISOString(),
      last_login_at: new Date().toISOString(),
      kelo_social_app_password_encrypted: encrypted,
      kelo_social_app_password_created_at: encrypted ? createdAt || new Date().toISOString() : null,
    };

    const { error } = await supabase.from("kelo_id_profiles").upsert(profileUpdate, { onConflict: "did" });
    if (error) throw error;

    const verificationStatus = existingProfile?.verification_status || "not_started";
    const redirectTo = verificationStatus === "approved" || verificationStatus === "pending" ? "/" : "/verify";
    return NextResponse.json({
      success: true,
      did: response.data.did,
      handle: response.data.handle,
      pdsUrl,
      verificationStatus,
      redirectTo,
      keloSocialQrReady: Boolean(encrypted),
      ...(warning ? { keloSocialQrWarning: warning } : {}),
    });
  } catch (error: any) {
    console.error("[auth/login]", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Connexion AT Protocol impossible." }, { status: 401 });
  }
}
