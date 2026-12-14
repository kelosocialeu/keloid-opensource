import { NextRequest, NextResponse } from "next/server";
import { localeFromGeo } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const country =
    request.headers.get("x-vercel-ip-country") ||
    request.headers.get("cf-ipcountry") ||
    request.headers.get("x-country-code") ||
    request.headers.get("x-geo-country");
  const region =
    request.headers.get("x-vercel-ip-country-region") ||
    request.headers.get("x-region-code") ||
    request.headers.get("x-geo-region");
  const browserLocale = request.headers.get("accept-language")?.split(",")[0] ?? null;

  const locale = localeFromGeo(country, region, browserLocale);

  return NextResponse.json(
    {
      locale,
      country: country?.toUpperCase() ?? null,
      region: region?.toUpperCase() ?? null,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
