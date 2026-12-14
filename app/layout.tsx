import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import KeloIdNavigation from "@/components/layout/KeloIdNavigation";
import OrganizationVerificationShortcut from "@/components/OrganizationVerificationShortcut";
import NfcVerificationShortcut from "@/components/NfcVerificationShortcut";
import DownloadKeloIdAppPopup from "@/components/DownloadKeloIdAppPopup";
import KeloIdLanguageProvider from "@/components/providers/KeloIdLanguageProvider";
import KeloIdNotifications from "@/components/notifications/KeloIdNotifications";
import LanguageSelector from "@/components/LanguageSelector";
import { getSession } from "@/lib/session";
import { DEFAULT_LOCALE, RTL_LOCALES, isSupportedLocale, localeFromGeo } from "@/lib/i18n";
import "./globals.css";

const KELO_ID_LOGO = "https://kelosocial.sirv.com/logoid.png";

export const metadata: Metadata = {
  title: { default: "Kelo ID", template: "%s | Kelo ID" },
  description: "Vérification d'identité et connexion rapide pour Kelo Social",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: KELO_ID_LOGO, type: "image/png" }],
    shortcut: KELO_ID_LOGO,
    apple: [{ url: KELO_ID_LOGO, type: "image/png" }],
  },
  openGraph: {
    title: "Kelo ID",
    description: "Vérification d'identité et connexion rapide pour Kelo Social",
    images: [KELO_ID_LOGO],
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Kelo ID",
    description: "Vérification d'identité et connexion rapide pour Kelo Social",
    images: [KELO_ID_LOGO],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#6757ff",
};

async function initialLanguage() {
  const cookieStore = await cookies();
  const stored = cookieStore.get("keloid-language")?.value;
  if (isSupportedLocale(stored)) return { locale: stored, automatic: false };

  const requestHeaders = await headers();
  const country =
    requestHeaders.get("x-vercel-ip-country") ||
    requestHeaders.get("cf-ipcountry") ||
    requestHeaders.get("x-country-code") ||
    requestHeaders.get("x-geo-country");
  const region =
    requestHeaders.get("x-vercel-ip-country-region") ||
    requestHeaders.get("x-region-code") ||
    requestHeaders.get("x-geo-region");
  const browserLocale = requestHeaders.get("accept-language")?.split(",")[0] ?? null;

  return {
    locale: localeFromGeo(country, region, browserLocale) ?? DEFAULT_LOCALE,
    automatic: true,
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = getSession();
  const language = await initialLanguage();

  return (
    <html
      lang={language.locale}
      dir={RTL_LOCALES.has(language.locale) ? "rtl" : "ltr"}
      suppressHydrationWarning
    >
      <body>
        <KeloIdLanguageProvider initialLocale={language.locale} initialAutomatic={language.automatic}>
          <div className="shell">
            <div className="app">{children}</div>
            {session && <KeloIdNavigation />}
            <OrganizationVerificationShortcut />
            <NfcVerificationShortcut />
            <DownloadKeloIdAppPopup />
          </div>
          <LanguageSelector />
          <KeloIdNotifications />
        </KeloIdLanguageProvider>
      </body>
    </html>
  );
}
