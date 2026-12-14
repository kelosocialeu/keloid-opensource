"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import {
  getNfcIdentityAvailability,
  type NfcIdentityAvailability,
} from "@/lib/nfc-identity";

export default function NfcVerificationShortcut() {
  const pathname = usePathname();
  const [availability, setAvailability] =
    useState<NfcIdentityAvailability | null>(null);

  useEffect(() => {
    if (pathname !== "/verify") return;

    let cancelled = false;
    getNfcIdentityAvailability().then((result) => {
      if (!cancelled) setAvailability(result);
    });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  if (pathname !== "/verify") return null;

  const stateLabel = !availability
    ? "Vérification du NFC…"
    : availability.secureIdentityReader
      ? availability.enabled
        ? "NFC sécurisé prêt"
        : "NFC présent mais désactivé"
      : availability.webNfcAvailable
        ? "NFC détecté par le navigateur"
        : availability.deviceCandidate
          ? "Téléphone Android — NFC à confirmer"
          : "NFC non détectable par ce navigateur";

  return (
    <div
      style={{
        position: "fixed",
        left: 16,
        right: 16,
        bottom: 82,
        zIndex: 55,
        margin: "0 auto",
        maxWidth: 430,
      }}
    >
      <Link
        href="/verify/nfc"
        className="btn primary"
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 4,
          padding: "14px 18px",
          boxShadow: "0 14px 40px rgba(42, 34, 110, .28)",
        }}
      >
        <span style={{ fontWeight: 900 }}>📱 Vérification par carte NFC</span>
        <span style={{ fontSize: 12, opacity: 0.9 }}>{stateLabel}</span>
      </Link>
    </div>
  );
}
