"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { KELO_ID_LANGUAGES } from "@/lib/i18n";
import { useKeloIdLanguage } from "@/components/providers/KeloIdLanguageProvider";

export default function LanguageSelector() {
  const { locale, automatic, setLanguage } = useKeloIdLanguage();
  const pathname = usePathname();
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    fetch("/api/session", { cache: "no-store" }).then((r) => r.json()).then((data) => setAuthenticated(Boolean(data?.authenticated))).catch(() => setAuthenticated(false));
  }, [pathname]);

  // Public visitors keep the selector on the landing page. Once connected,
  // language is managed from Settings so it does not cover notifications.
  if (authenticated && pathname !== "/settings") return null;

  const value = automatic ? "auto" : locale;
  return (
    <div data-no-translate style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <span aria-hidden="true">🌐</span>
      <select aria-label="Kelo ID · Langue" value={value} onChange={(event) => void setLanguage(event.target.value as typeof value)} style={{ border: 0, outline: 0, background: "transparent", color: "inherit", fontWeight: 800, cursor: "pointer" }}>
        <option value="auto">Automatique</option>
        {KELO_ID_LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </select>
    </div>
  );
}
