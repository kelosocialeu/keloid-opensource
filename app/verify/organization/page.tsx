"use client";

import Link from "next/link";
import { useState } from "react";

import {
  ORGANIZATION_TYPES,
  ORGANIZATION_TYPE_LABELS,
  OrganizationVerificationType,
} from "@/lib/organization-verification";

export default function OrganizationVerificationPage() {
  const [organizationType, setOrganizationType] =
    useState<OrganizationVerificationType>("enterprise");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  const isPoliticalParty = organizationType === "political_party";

  async function submit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    setSuccess(false);

    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());

    try {
      const response = await fetch(
        "/api/verification/organization/submit",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...payload,
            organizationType,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Envoi impossible."
        );
      }

      setSuccess(true);
      setMessage(
        data.autoApproved
          ? `Organisation vérifiée automatiquement avec un score de ${data.score} %. Vous pouvez maintenant la lier à Kelo Social.`
          : `Dossier enregistré avec un score de ${data.score} %. Il sera examiné par un administrateur.`
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Envoi impossible."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="content grid">
      <section className="hero">
        <p className="eyebrow">Kelo ID Organisation</p>
        <h1>Vérifier une organisation</h1>
        <p>
          Kelo ID compare les informations publiques et officielles de l’organisation. Les dossiers atteignant 80 % sans contradiction critique sont validés automatiquement.
        </p>
      </section>

      <section className="card grid">
        <h2>Type d’organisation</h2>
        <div className="grid">
          {ORGANIZATION_TYPES.map((type) => (
            <label key={type} className="notice">
              <input
                type="radio"
                name="organizationType"
                checked={organizationType === type}
                onChange={() => setOrganizationType(type)}
              />{" "}
              <strong>{ORGANIZATION_TYPE_LABELS[type]}</strong>
            </label>
          ))}
        </div>
      </section>

      <form className="card grid" onSubmit={submit}>
        <div className="field">
          <label htmlFor="legalName">Nom légal complet</label>
          <input id="legalName" name="legalName" required maxLength={200} />
        </div>

        <div className="field">
          <label htmlFor="publicName">Nom public ou marque</label>
          <input id="publicName" name="publicName" required maxLength={200} />
        </div>

        <div className="field">
          <label htmlFor="registrationNumber">
            {isPoliticalParty
              ? "Numéro officiel d’enregistrement ou identifiant légal"
              : "Numéro officiel d’enregistrement"}
          </label>
          <input id="registrationNumber" name="registrationNumber" required maxLength={120} />
        </div>

        <div className="field">
          <label htmlFor="country">Pays d’enregistrement</label>
          <input id="country" name="country" required maxLength={100} />
        </div>

        <div className="field">
          <label htmlFor="websiteUrl">Site officiel</label>
          <input id="websiteUrl" name="websiteUrl" type="url" required placeholder="https://exemple.org" />
        </div>

        <div className="field">
          <label htmlFor="professionalEmail">E-mail professionnel</label>
          <input id="professionalEmail" name="professionalEmail" type="email" required />
        </div>

        <div className="field">
          <label htmlFor="representativeName">Nom du représentant</label>
          <input id="representativeName" name="representativeName" required maxLength={160} />
        </div>

        <div className="field">
          <label htmlFor="representativeRole">Fonction du représentant</label>
          <input id="representativeRole" name="representativeRole" required maxLength={160} placeholder="Direction, communication, présidence…" />
        </div>

        <div className="field">
          <label htmlFor="officialRegistryUrl">Lien vers le registre officiel</label>
          <input id="officialRegistryUrl" name="officialRegistryUrl" type="url" required placeholder="https://registre-officiel…" />
          <p className="hint">
            {isPoliticalParty
              ? "Pour un parti politique, utilisez si possible le registre officiel des partis, l’autorité électorale compétente ou toute base publique officielle qui atteste son existence et son statut."
              : "Utilisez une page publique provenant d’un registre d’entreprise, d’association, d’université, de média ou d’institution."}
          </p>
        </div>

        <label className="notice">
          <input name="consent" value="yes" type="checkbox" required />{" "}
          Je confirme être autorisé à représenter cette organisation et j’accepte l’analyse automatique des informations publiques fournies.
        </label>

        {message && (
          <div className={success ? "success-panel" : "error-box"}>
            {message}
          </div>
        )}

        <button className="btn primary full" type="submit" disabled={loading || success}>
          {loading ? "Analyse en cours…" : success ? "Dossier envoyé" : "Analyser et envoyer le dossier"}
        </button>

        <Link href="/verify" className="btn secondary full">
          Vérifier une personne à la place
        </Link>
      </form>
    </main>
  );
}
