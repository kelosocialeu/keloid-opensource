import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  const response = NextResponse.next();
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
  response.headers.set("X-Permitted-Cross-Domain-Policies", "none");
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");

  if (process.env.NODE_ENV === "production") {
    response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  const origin = request.headers.get("origin");
  if (origin && request.method !== "GET" && request.method !== "HEAD" && request.nextUrl.pathname.startsWith("/api/")) {
    try {
      const receivedOrigin = new URL(origin).origin;
      const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL
        ? new URL(process.env.NEXT_PUBLIC_APP_URL).origin
        : `${request.nextUrl.protocol}//${request.nextUrl.host}`;
      if (receivedOrigin !== configuredOrigin) {
        return NextResponse.json({ error: "Origine non autorisée" }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Origine non autorisée" }, { status: 403 });
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
