"use client";

import { useEffect } from "react";

export default function PendingVerificationStatus() {
  useEffect(() => {
    const timer = window.setInterval(() => window.location.reload(), 20_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div role="status" aria-live="polite" style={{ display: "grid", justifyItems: "center", gap: 12 }}>
      <div aria-hidden="true" style={{ width: 96, height: 96, display: "grid", placeItems: "center", borderRadius: 28, background: "linear-gradient(145deg,#f0edff,#e9f0ff)", border: "1px solid #e0ddfa" }}>
        <span className="kelo-hourglass" style={{ display: "inline-block", fontSize: 54, lineHeight: 1, transformOrigin: "50% 55%", animation: "kelo-hourglass-spin 2.4s ease-in-out infinite" }}>⌛</span>
      </div>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 12px", borderRadius: 999, background: "#fff5df", color: "#875a10", fontSize: 12, fontWeight: 800, letterSpacing: ".04em", textTransform: "uppercase" }}>
        <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", background: "#d89b27" }} /> En cours de vérification
      </span>
      <style>{`@keyframes kelo-hourglass-spin { 0%, 12% { transform: rotate(0deg) } 38%, 62% { transform: rotate(180deg) } 88%, 100% { transform: rotate(360deg) } }
@media (prefers-reduced-motion: reduce) { .kelo-hourglass { animation: none !important; } }`}</style>
    </div>
  );
}
