"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export default function VerifyPage() {
  const [nativeNfcAvailable, setNativeNfcAvailable] = useState(false);

  useEffect(() => {
    setNativeNfcAvailable(Boolean((window as Window & { KeloIdNfc?: unknown }).KeloIdNfc));
  }, []);

  return (
    <main className="content grid">
      <section className="hero">
        <p className="eyebrow">Kelo ID</p>
        <h1>Choisissez votre méthode de vérification</h1>
        <p>
          Kelo ID est réservé aux personnes âgées de 18 ans ou plus. La date de naissance est contrôlée avant toute validation.
        </p>
      </section>

      <section className="notice grid">
        <strong>18 ans minimum</strong>
        <span className="muted">
          Une personne de moins de 18 ans ne peut pas terminer une vérification Kelo ID ni être validée pour Kelo Social.
        </span>
      </section>

      <section className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 18 }}>
        <article className="card grid">
          <div>
            <span className="status approved">Nouveau</span>
            <h2>Vérification automatique</h2>
            <p className="muted">
              Document d’identité, contrôle des informations et vidéo de présence. Les contrôles automatiques sont effectués avant le résultat ; en cas de doute, le dossier est transféré au contrôle humain plutôt que refusé automatiquement.
            </p>
          </div>
          <p className="muted">Méthode recommandée pour une vérification rapide.</p>
          <Link href="/verify/automatic" className="btn primary full">
            Vérification automatique
          </Link>
        </article>

        <article className="card grid">
          <div>
            <span className="status pending">Vérification manuelle</span>
            <h2>Informations personnelles + vidéo</h2>
            <p className="muted">
              Saisissez votre nom, prénom, date de naissance et nationalité, puis réalisez une courte vidéo de présence.
            </p>
          </div>
          <p className="muted">Après l’envoi, votre dossier sera examiné manuellement.</p>
          <Link href="/verify/personal" className="btn primary full">
            Choisir cette méthode
          </Link>
        </article>

        <article className="card grid">
          <div>
            <span className="status pending">Vérification manuelle</span>
            <h2>Carte d’identité + vidéo</h2>
            <p className="muted">
              Envoyez le recto et le verso de votre document, puis réalisez une courte vidéo de présence.
            </p>
          </div>
          <p className="muted">Après l’envoi, votre dossier sera examiné manuellement.</p>
          <Link href="/verify/document" className="btn primary full">
            Choisir cette méthode
          </Link>
        </article>

        {nativeNfcAvailable && (
          <article className="card grid">
            <div>
              <span className="status approved">Application mobile</span>
              <h2>Carte d’identité belge ou française — NFC</h2>
              <p className="muted">
                Dans l’application Kelo ID, la puce de votre carte est lue avec le lecteur NFC natif. La Belgique utilise le parcours MRZ/PACE/BAC ; la CNIe française utilise le CAN/PACE.
              </p>
            </div>
            <p className="muted">Cette méthode nécessite l’application Kelo ID et un téléphone Android compatible NFC.</p>
            <Link href="/verify/nfc" className="btn primary full">
              Vérifier avec NFC
            </Link>
          </article>
        )}
      </section>
    </main>
  );
}
