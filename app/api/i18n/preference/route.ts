import { NextRequest, NextResponse } from "next/server";
import { AtpAgent } from "@atproto/api";
import { getSession } from "@/lib/session";
import { isSupportedLocale } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const COLLECTION = "eu.keloid.preferences";
const RKEY = "self";

async function authenticatedAgent() {
  const session = getSession();
  if (!session) return null;

  const agent = new AtpAgent({ service: session.pdsUrl });
  await agent.resumeSession({
    did: session.did,
    handle: session.handle,
    accessJwt: session.accessJwt,
    refreshJwt: session.refreshJwt,
    active: true,
  });
  return { agent, session };
}

export async function GET() {
  try {
    const auth = await authenticatedAgent();
    if (!auth) return NextResponse.json({ language: null }, { status: 401 });

    try {
      const response = await auth.agent.api.com.atproto.repo.getRecord({
        repo: auth.session.did,
        collection: COLLECTION,
        rkey: RKEY,
      });
      const value = response.data?.value as { interfaceLanguage?: unknown } | undefined;
      const language = value?.interfaceLanguage;
      if (language === "auto" || (typeof language === "string" && isSupportedLocale(language))) {
        return NextResponse.json({ language }, { headers: { "Cache-Control": "private, no-store" } });
      }
      return NextResponse.json({ language: null }, { headers: { "Cache-Control": "private, no-store" } });
    } catch {
      return NextResponse.json({ language: null }, { headers: { "Cache-Control": "private, no-store" } });
    }
  } catch {
    return NextResponse.json({ language: null }, { status: 503 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = (await request.json()) as { language?: string };
    const language = body.language;
    if (language !== "auto" && !isSupportedLocale(language)) {
      return NextResponse.json({ error: "Unsupported locale" }, { status: 400 });
    }

    const auth = await authenticatedAgent();
    if (!auth) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    await auth.agent.api.com.atproto.repo.putRecord({
      repo: auth.session.did,
      collection: COLLECTION,
      rkey: RKEY,
      record: {
        $type: COLLECTION,
        interfaceLanguage: language,
        updatedAt: new Date().toISOString(),
      },
    });

    return NextResponse.json({ ok: true, language });
  } catch {
    return NextResponse.json({ error: "Unable to save language preference" }, { status: 503 });
  }
}
