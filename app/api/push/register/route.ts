import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(request: Request) {
  const session = getSession();
  if (!session?.did) return NextResponse.json({ error: "Non connecté." }, { status: 401 });

  const payload = await request.json().catch(() => ({}));
  const token = String(payload.token || "").trim();
  const platform = String(payload.platform || "").trim().toLowerCase();

  if (!token || platform !== "android") {
    return NextResponse.json({ error: "Abonnement push invalide." }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: existing } = await supabase
    .from("kelo_id_notification_subscriptions")
    .select("id")
    .eq("push_token", token)
    .maybeSingle();

  const payloadToStore = {
    channel: "fcm",
    endpoint: null,
    p256dh: null,
    auth: null,
    push_token: token,
    subject_did: session.did,
    user_agent: request.headers.get("user-agent") || "KeloIDAndroid",
    last_seen_at: new Date().toISOString(),
    enabled: true,
  };

  const query = existing?.id
    ? supabase.from("kelo_id_notification_subscriptions").update(payloadToStore).eq("id", existing.id)
    : supabase.from("kelo_id_notification_subscriptions").insert(payloadToStore);

  const { error } = await query;
  if (error) {
    console.error("[push/register]", error);
    return NextResponse.json({ error: "Impossible d'enregistrer les notifications push." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
