import { getKeloFirebaseMessaging } from "@/lib/firebase-admin";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function sendKeloIdPush({ title, body, url, targetDid }: { title: string; body: string; url?: string | null; targetDid?: string | null }) {
  const messaging = getKeloFirebaseMessaging();
  if (!messaging) return { sent: 0, configured: false };

  const supabase = getSupabaseAdmin();
  let query = supabase
    .from("kelo_id_notification_subscriptions")
    .select("id,push_token")
    .eq("channel", "fcm")
    .eq("enabled", true)
    .not("push_token", "is", null);

  if (targetDid) {
    query = query.eq("subject_did", targetDid);
  }

  const { data, error } = await query.limit(500);
  if (error) throw error;

  const tokens = Array.from(new Set((data || []).map((item) => item.push_token).filter((token): token is string => Boolean(token))));
  if (!tokens.length) return { sent: 0, configured: true };

  let sent = 0;
  for (let index = 0; index < tokens.length; index += 500) {
    const batch = tokens.slice(index, index + 500);
    const response = await messaging.sendEachForMulticast({
      tokens: batch,
      notification: { title, body },
      data: { ...(url ? { url } : {}) },
      android: { notification: { channelId: "kelo_id_general" } },
    });
    sent += response.successCount;

    const invalidTokens = response.responses
      .map((result, tokenIndex) => ({ result, token: batch[tokenIndex] }))
      .filter(({ result }) => !result.success && ["messaging/registration-token-not-registered", "messaging/invalid-registration-token"].includes(result.error?.code || ""))
      .map(({ token }) => token);

    if (invalidTokens.length) {
      await supabase.from("kelo_id_notification_subscriptions").update({ enabled: false }).in("push_token", invalidTokens);
    }
  }

  return { sent, configured: true };
}
