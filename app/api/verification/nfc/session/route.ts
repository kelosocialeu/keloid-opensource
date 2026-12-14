import { NextResponse } from "next/server";

import { getSession } from "@/lib/session";

export async function GET() {
  const session = getSession();

  if (!session) {
    return NextResponse.json(
      { error: "Connexion requise." },
      { status: 401 }
    );
  }

  return NextResponse.json({
    did: session.did,
    handle: session.handle,
  });
}
