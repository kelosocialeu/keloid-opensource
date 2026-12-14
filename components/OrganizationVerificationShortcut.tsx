"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function OrganizationVerificationShortcut() {
  const pathname = usePathname();

  if (pathname !== "/verify") {
    return null;
  }

  return (
    <div
      style={{
        position: "fixed",
        right: 16,
        bottom: 16,
        zIndex: 50,
        maxWidth: 320,
      }}
    >
      <Link
        href="/verify/organization"
        className="btn primary"
        style={{
          display: "flex",
          boxShadow: "0 14px 40px rgba(42, 34, 110, .28)",
        }}
      >
        Vérifier une organisation
      </Link>
    </div>
  );
}
