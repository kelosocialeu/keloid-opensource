import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";

function createCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(12);
  const raw = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export async function POST(request: Request) {
  const session = getSession();
  if (!session) return NextResponse.redirect(new URL("/login", request.url), 303);

  const supabase = getSupabaseAdmin();
  const { data: profile } = await supabase
    .from("kelo_id_profiles")
    .select("verification_status, kelo_social_linked_at")
    .eq("did", session.did)
    .maybeSingle();

  if (profile?.verification_status !== "approved" || profile?.kelo_social_linked_at) {
    return NextResponse.redirect(new URL("/", request.url), 303);
  }

  await supabase.from("kelo_id_link_tokens").delete()
    .eq("subject_did", session.did)
    .eq("purpose", "kelo_social_verification")
    .is("used_at", null);

  await supabase.from("kelo_id_link_tokens").insert({
    subject_did: session.did,
    code: createCode(),
    purpose: "kelo_social_verification",
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  });

  return NextResponse.redirect(new URL("/link", request.url), 303);
}
