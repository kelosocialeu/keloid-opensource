"use client";

import { useState } from "react";

interface Props {
  challenge: string;
  returnTo: string;
  signedIn: boolean;
  verified: boolean;
  handle?: string;
}

export default function KeloSocialAuthorizeClient({
  challenge,
  returnTo,
  signedIn,
  verified,
  handle,
}: Props) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Connexion Kelo ID impossible.");
      }

      window.location.reload();
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Connexion Kelo ID impossible."
      );
      setLoading(false);
    }
  }

  async function authorize() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/link/qr/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Autorisation impossible.");
      }

      window.location.assign(returnTo);
    } catch (authorizeError) {
      setError(
        authorizeError instanceof Error
          ? authorizeError.message
          : "Autorisation impossible."
      );
      setLoading(false);
    }
  }

  if (!signedIn) {
    return (
      <form onSubmit={signIn} className="card grid login-card">
        <div>
          <p className="eyebrow dark">Connexion requise</p>
          <h2>Connectez-vous à Kelo ID</h2>
          <p className="muted">
            Après la connexion, vous resterez sur cette page pour autoriser Kelo Social.
          </p>
        </div>

        <div className="field">
          <label htmlFor="identifier">Handle AT Protocol</label>
          <input
            id="identifier"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            required
            autoComplete="username"
            autoCapitalize="none"
          />
        </div>

        <div className="field">
          <label htmlFor="password">Mot de passe</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            autoComplete="current-password"
          />
        </div>

        {error && <p className="error">{error}</p>}

        <button className="btn primary full" type="submit" disabled={loading}>
          {loading ? "Connexion..." : "Se connecter à Kelo ID"}
        </button>
      </form>
    );
  }

  if (!verified) {
    return (
      <section className="card grid">
        <h2>Identité non vérifiée</h2>
        <p className="muted">
          Votre identité Kelo ID doit être approuvée avant de pouvoir vous connecter à Kelo Social avec cette méthode.
        </p>
        <a href="/verify" className="btn primary full">Vérifier mon identité</a>
      </section>
    );
  }

  return (
    <section className="card grid">
      <p className="eyebrow dark">Connexion sécurisée</p>
      <h2>Se connecter à Kelo Social</h2>
      <p className="muted">
        Vous êtes connecté à Kelo ID en tant que <strong>@{handle}</strong>. En continuant, Kelo Social ouvrira ce compte sur cet appareil.
      </p>

      {error && <p className="error">{error}</p>}

      <button className="btn primary full" type="button" onClick={authorize} disabled={loading}>
        {loading ? "Connexion..." : "Continuer vers Kelo Social"}
      </button>
    </section>
  );
}
