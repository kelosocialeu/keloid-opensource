"use client";

import { useEffect, useMemo, useState } from "react";
import {
  getNfcIdentityAvailability,
  readIdentityCardWithNfc,
  registerNfcDeviceSigningKey,
  type NfcIdentityAvailability,
} from "@/lib/nfc-identity";
import { isAtLeastAge, maximumBirthDateForAge } from "@/lib/age";
import { NFC_IDENTITY_COUNTRIES, getNfcIdentityCountryProfile } from "@/lib/nfc-identity-countries";

const COUNTRIES = [
  ["BE", "Belgique — eID"],
  ["FR", "France — CNIe"],
  ["IT", "Italie — CIE"],
  ["NL", "Pays-Bas — carte d’identité"],
  ["ES", "Espagne — DNIe"],
  ["DE", "Allemagne — Personalausweis"],
  ["PT", "Portugal — Cartão de Cidadão"],
] as const;

const CAN_COUNTRIES = new Set(["FR", "IT", "ES", "DE", "PT"]);

export default function NfcVerifyPage() {
  const [availability, setAvailability] = useState<NfcIdentityAvailability | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [issuerCountry, setIssuerCountry] = useState("BE");
  const [documentNumber, setDocumentNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [can, setCan] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const maxBirthDate = useMemo(() => maximumBirthDateForAge(18), []);

  useEffect(() => {
    let cancelled = false;
    getNfcIdentityAvailability().then((result) => { if (!cancelled) setAvailability(result); });
    return () => { cancelled = true; };
  }, []);

  const countryProfile = getNfcIdentityCountryProfile(issuerCountry);
  const requiresCan = countryProfile?.accessMethod === "can";

  async function verifyWithNfc(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setSuccess(false);
    if (!countryProfile?.nfcIdentityCard) {
      setMessage("Cette carte d’identité n’est pas prise en charge pour la vérification NFC Kelo ID.");
      return;
    }
    if (!availability?.secureIdentityReader) {
      setMessage("La vérification NFC est disponible uniquement dans l’application mobile Kelo ID sur un téléphone Android compatible.");
      return;
    }
    if (!availability.enabled) {
      setMessage("Activez le NFC dans les réglages du téléphone puis réessayez.");
      return;
    }
    if (!isAtLeastAge(birthDate, 18)) {
      setMessage("Kelo ID et Kelo Social sont réservés aux personnes âgées de 18 ans ou plus.");
      return;
    }
    if (requiresCan && !/^\d{6}$/.test(can.replace(/\s/g, ""))) {
      setMessage("Pour cette carte d’identité, saisissez le CAN à 6 chiffres indiqué sur la carte.");
      return;
    }

    setLoading(true);
    try {
      await registerNfcDeviceSigningKey();
      const proof = await readIdentityCardWithNfc({
        firstName,
        lastName,
        birthDate,
        issuerCountry,
        documentNumber,
        expiryDate,
        can: can || undefined,
      });
      const response = await fetch("/api/verification/nfc/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName, lastName, birthDate, proof }),
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error || "La vérification NFC a été refusée.");
        return;
      }
      setSuccess(true);
      setMessage("Carte d’identité vérifiée. Les données authentifiées de la puce correspondent.");
      window.setTimeout(() => { window.location.href = "/"; }, 1400);
    } catch (error) {
      console.error("Vérification NFC impossible :", error);
      setMessage(error instanceof Error ? error.message : "Impossible de lire le document par NFC.");
    } finally {
      setLoading(false);
    }
  }

  if (availability === null) {
    return <main className="content grid"><section className="card grid"><h1>Vérification NFC</h1><p className="muted">Vérification des capacités NFC de l’appareil…</p></section></main>;
  }

  if (!availability.secureIdentityReader) {
    return (
      <main className="content grid">
        <section className="hero">
          <h1>Vérification NFC</h1>
          <p>La vérification NFC n’est pas disponible sur ordinateur ni dans un navigateur classique.</p>
        </section>
        <section className="card grid">
          <strong>Utilisez l’application mobile Kelo ID</strong>
          <p className="muted">Ouvrez Kelo ID sur un téléphone Android compatible NFC pour utiliser cette méthode.</p>
          <a className="btn primary full" href="/verify">Choisir une autre méthode</a>
        </section>
      </main>
    );
  }

  return (
    <main className="content grid">
      <section className="hero">
        <h1>Vérification NFC</h1>
        <p>Lecture sécurisée de la puce pour les documents d’identité électroniques de Belgique, France, Italie, Pays-Bas, Espagne, Allemagne et Portugal. Vous devez avoir au moins 18 ans.</p>
      </section>

      <form className="card grid" onSubmit={verifyWithNfc}>
        <section className="notice grid">
          <strong>{availability.enabled ? "NFC sécurisé prêt" : "NFC présent mais désactivé"}</strong>
          <span className="muted">La lecture utilise le lecteur NFC natif de l’application Kelo ID.</span>
        </section>
        <div className="field"><label htmlFor="nfcIssuerCountry">Carte d’identité</label><select id="nfcIssuerCountry" value={issuerCountry} onChange={(e) => { setIssuerCountry(e.target.value); setCan(""); }} required>{NFC_IDENTITY_COUNTRIES.map((country) => <option key={country.code} value={country.code}>{country.label} — {country.documentLabel}</option>)}</select></div>
        <div className="field"><label htmlFor="nfcFirstName">Prénom</label><input id="nfcFirstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} required /></div>
        <div className="field"><label htmlFor="nfcLastName">Nom</label><input id="nfcLastName" value={lastName} onChange={(e) => setLastName(e.target.value)} required /></div>
        <div className="field"><label htmlFor="nfcBirthDate">Date de naissance</label><input id="nfcBirthDate" type="date" value={birthDate} max={maxBirthDate} onChange={(e) => setBirthDate(e.target.value)} required /></div>
        <div className="field"><label htmlFor="nfcDocumentNumber">Numéro de la carte</label><input id="nfcDocumentNumber" value={documentNumber} onChange={(e) => setDocumentNumber(e.target.value)} autoCapitalize="characters" required /></div>
        <div className="field"><label htmlFor="nfcExpiryDate">Date d’expiration</label><input id="nfcExpiryDate" type="date" value={expiryDate} max="9999-12-31" onChange={(e) => setExpiryDate(e.target.value)} required /></div>
        {requiresCan && (
          <div className="field">
            <label htmlFor="nfcCan">CAN — Card Access Number</label>
            <input id="nfcCan" value={can} onChange={(e) => setCan(e.target.value.replace(/\s/g, "").slice(0, 6))} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
          </div>
        )}
        <section className="notice grid">
          <strong>Maintenez le document contre le téléphone</strong>
          <span className="muted">Kelo ID utilise PACE/BAC selon le document. Pour la France, l’Italie, l’Espagne, l’Allemagne et le Portugal, le CAN à 6 chiffres est utilisé pour ouvrir les documents compatibles. L’intégrité cryptographique du document est vérifiée avant validation.</span>
        </section>
        {message && <p className={success ? "success" : "error"}>{message}</p>}
        <button type="submit" className="btn primary full" disabled={loading || !availability.enabled}>{loading ? "Lecture sécurisée…" : availability.enabled ? "Lire la carte d’identité par NFC" : "Activez le NFC pour continuer"}</button>
        <a className="btn secondary full" href="/verify">Choisir une autre méthode</a>
      </form>
    </main>
  );
}
