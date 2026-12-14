import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";

function getPdsConfig() {
  const baseUrl = process.env.KELO_PDS_URL;
  const apiKey = process.env.KELO_PDS_API_KEY;

  if (!baseUrl || !apiKey || apiKey.length < 32) {
    throw new Error("La connexion sécurisée à Kelo PDS n’est pas configurée.");
  }

  const parsed = new URL(baseUrl);
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== "pds.kelosocial.eu" ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error("L’adresse de Kelo PDS configurée n’est pas autorisée.");
  }

  return { baseUrl: parsed.origin, apiKey };
}

function requireSession() {
  const session = getSession();
  if (!session) {
    return {
      session: null,
      response: NextResponse.json({ error: "Connectez-vous à Kelo ID pour continuer." }, { status: 401 }),
    };
  }
  return { session, response: null };
}

async function readPdsResponse(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      data: null,
      response: NextResponse.json(
        { error: typeof data.error === "string" ? data.error : "Kelo PDS n’a pas pu traiter cette demande." },
        { status: response.status }
      ),
    };
  }
  return { data, response: null };
}

export async function GET(request: Request) {
  try {
    const auth = requireSession();
    if (auth.response) return auth.response;
    if (!auth.session) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

    const params = new URL(request.url).searchParams;
    const challenge = params.get("challenge")?.trim() || "";
    const code = (params.get("code") || "").toUpperCase().replace(/[\s-]/g, "");
    if (!/^[A-Za-z0-9_-]{43}$/.test(challenge) && !/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(code)) {
      return NextResponse.json({ error: "QR ou code Kelo PDS invalide." }, { status: 404 });
    }

    const { baseUrl, apiKey } = getPdsConfig();
    const url = new URL("/kelo-id/oauth/qr", baseUrl);
    if (challenge) url.searchParams.set("challenge", challenge);
    else url.searchParams.set("code", code);
    url.searchParams.set("did", auth.session.did);

    const response = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    const result = await readPdsResponse(response);
    if (result.response) return result.response;

    return NextResponse.json(result.data, {
      headers: { "Cache-Control": "no-store, private" },
    });
  } catch (error) {
    console.error("[kelo-pds/oauth-qr:get]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Impossible de lire ce QR Kelo PDS." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = requireSession();
    if (auth.response) return auth.response;
    if (!auth.session) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

    const body = await request.json();
    const challenge = String(body.challenge || "").trim();
    const code = String(body.code || "").toUpperCase().replace(/[\s-]/g, "");
    const action = String(body.action || "approve");

    if (!/^[A-Za-z0-9_-]{43}$/.test(challenge) && !/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(code)) {
      return NextResponse.json({ error: "QR ou code Kelo PDS invalide." }, { status: 400 });
    }
    if (action !== "approve" && action !== "deny") {
      return NextResponse.json({ error: "Action invalide." }, { status: 400 });
    }

    const { baseUrl, apiKey } = getPdsConfig();
    const response = await fetch(new URL("/kelo-id/oauth/qr/approve", baseUrl), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        ...(challenge ? { challenge } : { code }),
        did: auth.session.did,
        action,
      }),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });

    const result = await readPdsResponse(response);
    if (result.response) return result.response;

    return NextResponse.json(result.data, {
      headers: { "Cache-Control": "no-store, private" },
    });
  } catch (error) {
    console.error("[kelo-pds/oauth-qr:post]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Impossible de traiter cette autorisation Kelo PDS." },
      { status: 500 }
    );
  }
}
