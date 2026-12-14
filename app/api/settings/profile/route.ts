import { NextResponse } from "next/server";
import { AtpAgent } from "@atproto/api";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  try {
    const agent = new AtpAgent({ service: session.pdsUrl });
    await agent.resumeSession({
      did: session.did,
      handle: session.handle,
      accessJwt: session.accessJwt,
      refreshJwt: session.refreshJwt,
      active: true,
    });

    let avatar: string | null = null;
    let displayName = session.handle;

    try {
      const profile = await agent.api.app.bsky.actor.getProfile({ actor: session.did });
      avatar = profile.data.avatar || null;
      displayName = profile.data.displayName || profile.data.handle || session.handle;
    } catch {
      // Fallback below for custom PDS configurations.
    }

    if (!avatar) {
      try {
        const record = await agent.api.com.atproto.repo.getRecord({
          repo: session.did,
          collection: "app.bsky.actor.profile",
          rkey: "self",
        });

        const value = record.data.value as {
          displayName?: string;
          avatar?: { ref?: { $link?: string } };
        };

        displayName = value.displayName || displayName;
        const cid = value.avatar?.ref?.$link;

        if (cid) {
          avatar = new URL(
            `/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(session.did)}&cid=${encodeURIComponent(cid)}`,
            session.pdsUrl,
          ).toString();
        }
      } catch {
        // Keep Kelo ID usable if the profile record is temporarily unavailable.
      }
    }

    return NextResponse.json({
      did: session.did,
      handle: session.handle,
      displayName,
      avatar,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({
      did: session.did,
      handle: session.handle,
      displayName: session.handle,
      avatar: null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  }
}
