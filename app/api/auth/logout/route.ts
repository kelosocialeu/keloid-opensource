import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/session";

const KELO_ID_URL = "https://kelo-id.eu";

export async function POST() {
  clearSessionCookie();
  return NextResponse.redirect(new URL("/login", KELO_ID_URL), 303);
}
