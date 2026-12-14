import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Vous devez être connecté." }, { status: 401 });

  try {
    const body = await request.json() as { currentPassword?: string; newPassword?: string };
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");
    if (!currentPassword || !newPassword) return NextResponse.json({ error: "Les deux mots de passe sont obligatoires." }, { status: 400 });
    if (newPassword.length < 8) return NextResponse.json({ error: "Le nouveau mot de passe doit contenir au moins 8 caractères." }, { status: 400 });
    if (currentPassword === newPassword) return NextResponse.json({ error: "Le nouveau mot de passe doit être différent de l’ancien." }, { status: 400 });

    const response = await fetch(`${session.pdsUrl}/xrpc/com.atproto.server.changePassword`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.accessJwt}` },
      body: JSON.stringify({ oldPassword: currentPassword, newPassword }),
      cache: "no-store",
    });

    if (!response.ok) {
      let message = "Impossible de modifier le mot de passe.";
      try {
        const data = await response.json() as { message?: string; error?: string };
        if (data.error === "InvalidPassword" || /invalid password/i.test(data.message || "")) message = "Le mot de passe actuel est incorrect.";
        else if (data.message) message = data.message;
      } catch {}
      return NextResponse.json({ error: message }, { status: response.status >= 400 && response.status < 500 ? response.status : 502 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[settings/password]", error);
    return NextResponse.json({ error: "Le service de changement de mot de passe est temporairement indisponible." }, { status: 503 });
  }
}
