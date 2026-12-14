"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { KELO_ID_LANGUAGES } from "@/lib/i18n";
import { useKeloIdLanguage } from "@/components/providers/KeloIdLanguageProvider";

const LOGO = "https://kelosocial.sirv.com/logoid.png";
const KELO_GRADIENT = "linear-gradient(90deg,#7d4cff 0%,#b14fff 50%,#ff4fa0 100%)";

export default function SettingsPage() {
  const { locale, automatic, setLanguage } = useKeloIdLanguage();
  const [profile, setProfile] = useState<{ handle: string; displayName?: string; avatar?: string; did: string } | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { fetch("/api/settings/profile", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((data) => data && setProfile(data)).catch(() => undefined); }, []);

  async function changePassword(event: React.FormEvent) {
    event.preventDefault(); setMessage(""); setError("");
    if (newPassword.length < 8) { setError("Le nouveau mot de passe doit contenir au moins 8 caractères."); return; }
    if (newPassword !== confirmPassword) { setError("Les deux nouveaux mots de passe ne correspondent pas."); return; }
    setSaving(true);
    try {
      const response = await fetch("/api/settings/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword, newPassword }) });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "Impossible de modifier le mot de passe."); return; }
      setMessage("Votre mot de passe a été modifié avec succès."); setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
    } catch { setError("Impossible de joindre Kelo ID pour le moment."); } finally { setSaving(false); }
  }

  const value = automatic ? "auto" : locale;
  return <main style={{ minHeight: "100vh", padding: "28px", background: "radial-gradient(circle at 80% 0%,rgba(213,76,255,.13),transparent 30%),radial-gradient(circle at 5% 20%,rgba(125,76,255,.13),transparent 32%),var(--bg)" }}>
    <div style={{ width: "min(100%,980px)", margin: "0 auto" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 18, marginBottom: 22 }}><div style={{ display: "flex", alignItems: "center", gap: 12 }}><img src={LOGO} alt="Kelo ID" width={50} height={50} style={{ borderRadius: 15, objectFit: "contain" }}/><div><p className="eyebrow dark" style={{ marginBottom: 2 }}>Kelo ID</p><h1 style={{ margin: 0, letterSpacing: "-.035em" }}>Paramètres</h1></div></div><Link href="/" className="btn secondary">← Retour</Link></header>
      <section style={{ position: "relative", overflow: "hidden", padding: "28px", borderRadius: 30, color: "#fff", background: KELO_GRADIENT, backgroundSize: "200% 200%", boxShadow: "0 22px 55px rgba(125,76,255,.2)", marginBottom: 18 }}>
        <div style={{ position: "relative", zIndex: 1, display: "flex", alignItems: "center", gap: 18 }}><img src={profile?.avatar || LOGO} alt="Photo de profil" width={82} height={82} style={{ borderRadius: "50%", objectFit: "cover", background: "rgba(255,255,255,.16)", border: "3px solid rgba(255,255,255,.55)" }}/><div><p style={{ margin: "0 0 5px", opacity: .82, fontWeight: 800 }}>Compte Kelo ID</p><h2 style={{ margin: 0, fontSize: "clamp(1.5rem,4vw,2.2rem)" }}>{profile?.displayName || profile?.handle || "Votre compte"}</h2><p style={{ margin: "5px 0 0", opacity: .86 }}>@{profile?.handle || "..."}</p></div></div><div style={{ position: "absolute", width: 220, height: 220, right: -80, top: -100, borderRadius: "50%", background: "rgba(255,255,255,.12)" }}/>
      </section>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 18 }}>
        <section className="card grid" style={{ gap: 16 }}><div><p className="eyebrow dark">Langue</p><h2 style={{ margin: "5px 0" }}>Langue de Kelo ID</h2><p className="muted" style={{ marginBottom: 0 }}>Ce choix est conservé sur votre compte et vous suit sur Kelo ID.</p></div><select value={value} onChange={(e) => void setLanguage(e.target.value as typeof value)} style={{ width: "100%", border: "1px solid var(--border)", borderRadius: 16, padding: 14, background: "#fafbff", fontWeight: 750 }}><option value="auto">🌍 Automatique</option>{KELO_ID_LANGUAGES.map(([code,label]) => <option key={code} value={code}>{label}</option>)}</select></section>
        <section className="card grid" style={{ gap: 16 }}><div><p className="eyebrow dark">Sécurité</p><h2 style={{ margin: "5px 0" }}>Changer le mot de passe</h2><p className="muted" style={{ marginBottom: 0 }}>Modifiez le mot de passe de votre compte AT Protocol.</p></div><form onSubmit={changePassword} className="grid" style={{ gap: 12 }}><div className="field"><label htmlFor="current-password">Mot de passe actuel</label><input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(e)=>setCurrentPassword(e.target.value)} required /></div><div className="field"><label htmlFor="new-password">Nouveau mot de passe</label><input id="new-password" type="password" autoComplete="new-password" value={newPassword} onChange={(e)=>setNewPassword(e.target.value)} minLength={8} required /></div><div className="field"><label htmlFor="confirm-password">Confirmer le nouveau mot de passe</label><input id="confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e)=>setConfirmPassword(e.target.value)} minLength={8} required /></div>{error&&<div className="error-box"><p className="error">{error}</p></div>}{message&&<div className="success-panel">{message}</div>}<button className="btn primary full" type="submit" disabled={saving}>{saving?"Modification...":"Modifier le mot de passe"}</button></form></section>
      </div>
    </div>
  </main>;
}
