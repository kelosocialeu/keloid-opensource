import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(request: Request) {
  const session = getSession();
  // Private notifications are scoped to the authenticated session only.
  // Never trust a DID supplied by an unauthenticated query parameter.
  const did = session?.did || null;
  const supabase = getSupabaseAdmin();
  const filter = did ? `target_scope.eq.all,target_did.eq.${did}` : "target_scope.eq.all";
  const { data, error } = await supabase
    .from("kelo_id_notifications")
    .select("id,title,body,url,kind,target_scope,target_did,created_at,published_at")
    .or(filter)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error("[notifications]", error);
    return NextResponse.json({ notifications: [] }, { status: 500 });
  }

  return NextResponse.json({ notifications: data || [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const session = getSession();
  if (!session) return NextResponse.json({ error: "Non connecté." }, { status: 401 });

  const payload = await request.json().catch(() => ({}));
  const notificationId = String(payload.notificationId || "").trim();
  if (!notificationId) return NextResponse.json({ error: "Notification invalide." }, { status: 400 });

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("kelo_id_notification_reads").upsert({
    notification_id: notificationId,
    subject_did: session.did,
    read_at: new Date().toISOString(),
  }, { onConflict: "notification_id,subject_did" });

  if (error) return NextResponse.json({ error: "Impossible de marquer la notification." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
