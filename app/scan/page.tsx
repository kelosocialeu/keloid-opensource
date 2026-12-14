"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import styles from "./scan.module.css";

declare global {
  interface Window {
    BarcodeDetector?: new (options: { formats: string[] }) => {
      detect(source: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
    };
  }
}

type QrPurpose = "kelo_social_verification" | "kelo_social_login" | "kelo_pds_oauth";

interface PdsOAuthDetails {
  clientName?: string;
  clientId?: string;
  scope?: string;
  loginHint?: string | null;
  accountDid?: string;
  accountHandle?: string;
  expiresAt?: number;
}

function extractChallenge(value: string): string {
  try {
    const url = new URL(value);
    return url.searchParams.get("challenge") || "";
  } catch {
    return value.trim();
  }
}

export default function ScanPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processingRef = useRef(false);

  const [challenge, setChallenge] = useState("");
  const [purpose, setPurpose] = useState<QrPurpose | null>(null);
  const [oauthDetails, setOauthDetails] = useState<PdsOAuthDetails | null>(null);
  const [message, setMessage] = useState("");
  const [scanning, setScanning] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [loginCode, setLoginCode] = useState("");
  const [approvingCode, setApprovingCode] = useState(false);
  const [oauthManualCode, setOauthManualCode] = useState("");

  function stopScanner() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
  }

  async function approveChallenge(rawChallenge: string, action: "approve" | "deny" = "approve", manualCode = false): Promise<boolean> {
    const cleanChallenge = extractChallenge(rawChallenge);
    if (!cleanChallenge) {
      setMessage("QR invalide.");
      return false;
    }

    if (purpose === "kelo_pds_oauth") {
      const response = await fetch("/api/integrations/kelo-pds/oauth/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(manualCode ? { code: cleanChallenge, action } : { challenge: cleanChallenge, action }),
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error || "Impossible de traiter cette demande Kelo PDS.");
        return false;
      }
      setMessage(
        action === "deny"
          ? "Demande de connexion Kelo PDS refusée."
          : "Connexion autorisée sur Kelo PDS. Retournez à l’application pour terminer la connexion."
      );
      setChallenge("");
      setPurpose(null);
      setOauthDetails(null);
      setOauthManualCode("");
      return true;
    }

    const response = await fetch("/api/link/qr/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challenge: cleanChallenge }),
    });
    const data = await response.json();

    if (!response.ok) {
      setMessage(data.error || "Impossible de valider ce QR.");
      return false;
    }

    if (data.purpose === "kelo_social_login") {
      setMessage("Connexion autorisée. Kelo Social va ouvrir automatiquement votre compte.");
    } else {
      setMessage("Vérification liée à Kelo Social. Vous pouvez retourner sur Kelo Social.");
    }

    setChallenge("");
    setPurpose(null);
    return true;
  }

  async function confirmChallenge(action: "approve" | "deny" = "approve", manualCode = false) {
    if (processingRef.current) return;
    processingRef.current = true;
    setProcessing(true);
    try {
      await approveChallenge(manualCode ? oauthManualCode : challenge, action, manualCode);
    } catch (error) {
      console.error("Validation du QR impossible :", error);
      setMessage("La validation n’a pas abouti. Réessayez dans un instant.");
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  }

  async function processChallenge(rawValue: string) {
    if (processingRef.current) return;
    const cleanChallenge = extractChallenge(rawValue);
    if (!cleanChallenge) {
      setMessage("QR invalide.");
      return;
    }

    processingRef.current = true;
    setProcessing(true);
    setOauthManualCode("");
    setMessage("Lecture du QR en cours…");

    try {
      // Kelo PDS uses a 256-bit base64url token (43 characters). Existing
      // Kelo Social QR challenges are UUIDs and continue directly through their
      // original Supabase flow without depending on Kelo PDS.
      if (/^[A-Za-z0-9_-]{43}$/.test(cleanChallenge)) {
        let pdsResponse: Response | null = null;
        try {
          pdsResponse = await fetch(
            `/api/integrations/kelo-pds/oauth/qr?challenge=${encodeURIComponent(cleanChallenge)}`,
            { method: "GET", cache: "no-store" }
          );
        } catch {
          // The existing Kelo Social QR flow remains independent of Kelo PDS.
        }

        if (pdsResponse?.ok) {
          const pdsData = await pdsResponse.json();
          setChallenge(cleanChallenge);
          setPurpose("kelo_pds_oauth");
          setOauthDetails(pdsData as PdsOAuthDetails);
          setMessage("");
          return;
        }

        if (pdsResponse && pdsResponse.status !== 404) {
          const pdsData = await pdsResponse.json().catch(() => ({}));
          setMessage(pdsData.error || "Impossible de lire ce QR Kelo PDS.");
          return;
        }
      }

      const response = await fetch(
        `/api/link/qr/approve?challenge=${encodeURIComponent(cleanChallenge)}`,
        { method: "GET", cache: "no-store" }
      );
      const data = await response.json();

      if (!response.ok) {
        setMessage(data.error || "Impossible de lire ce QR.");
        return;
      }

      const detectedPurpose = data.purpose as QrPurpose;
      if (detectedPurpose === "kelo_social_login") {
        setMessage("QR de connexion reconnu. Autorisation en cours…");
        await approveChallenge(cleanChallenge);
        return;
      }

      setChallenge(cleanChallenge);
      setPurpose(detectedPurpose);
      setOauthDetails(null);
      setMessage("");
    } catch (error) {
      console.error("Impossible de traiter le QR :", error);
      setMessage("Impossible de traiter ce QR pour le moment.");
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  }

  async function approveLoginCode() {
    const normalized = loginCode.toUpperCase().replace(/[\s-]/g, "");
    if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(normalized)) {
      setMessage("Saisissez les 12 caractères du code, avec ou sans les deux tirets.");
      return;
    }

    setApprovingCode(true);
    setChallenge("");
    setPurpose(null);
    setOauthDetails(null);
    setOauthManualCode("");
    setMessage("Vérification du code de connexion…");
    try {
      // Resolve PDS codes first. A 404 falls through to the legacy Kelo Social
      // code endpoint so its existing flow remains independent and unchanged.
      const pdsResponse = await fetch(
        `/api/integrations/kelo-pds/oauth/qr?code=${encodeURIComponent(normalized)}`,
        { method: "GET", cache: "no-store" }
      );
      if (pdsResponse.ok) {
        const pdsData = await pdsResponse.json();
        setChallenge("");
        setOauthManualCode(normalized);
        setPurpose("kelo_pds_oauth");
        setOauthDetails(pdsData as PdsOAuthDetails);
        setLoginCode("");
        setMessage("");
        return;
      }
      if (pdsResponse.status !== 404) {
        const pdsData = await pdsResponse.json().catch(() => ({}));
        setMessage(pdsData.error || "Impossible de vérifier ce code Kelo PDS.");
        return;
      }

      const response = await fetch("/api/link/code/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: normalized }),
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error || "Code inconnu ou expiré. Vérifiez le code affiché sur Kelo Social ou Kelo PDS.");
        return;
      }
      setLoginCode("");
      setMessage("Code accepté. Kelo Social va ouvrir automatiquement votre compte.");
    } catch (error) {
      console.error("Validation du code de connexion impossible :", error);
      setMessage("Impossible de valider ce code pour le moment. Réessayez.");
    } finally {
      setApprovingCode(false);
    }
  }

  useEffect(() => {
    const challengeFromUrl = new URLSearchParams(window.location.search).get("challenge");
    if (challengeFromUrl) void processChallenge(challengeFromUrl);
  }, []);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  async function startScanner() {
    setMessage("");
    setChallenge("");
    setPurpose(null);
    setOauthDetails(null);
    setOauthManualCode("");

    if (!window.BarcodeDetector) {
      setMessage("Ce navigateur ne prend pas encore en charge la lecture QR automatique. Utilisez un navigateur compatible ou saisissez le contenu du QR manuellement.");
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage("L’accès à la caméra n’est pas disponible. Vérifiez que vous utilisez une connexion sécurisée (HTTPS), puis saisissez le QR manuellement.");
      return;
    }

    try {
      stopScanner();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      setScanning(true);

      const scan = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          const results = await detector.detect(videoRef.current);
          if (results[0]?.rawValue) {
            const rawValue = results[0].rawValue;
            stopScanner();
            await processChallenge(rawValue);
            return;
          }
        } catch (error) {
          console.error("Erreur de lecture QR :", error);
        }
        if (streamRef.current) window.setTimeout(scan, 350);
      };
      void scan();
    } catch (error) {
      console.error("Impossible d’accéder à la caméra :", error);
      setMessage("Impossible d’ouvrir la caméra. Autorisez l’accès dans les réglages du navigateur, puis réessayez ou saisissez le QR manuellement.");
    }
  }

  const messageTone = message.startsWith("Connexion autorisée") || message.startsWith("Vérification liée") || message.startsWith("Code accepté")
    ? styles.success
    : message.startsWith("Impossible") || message.startsWith("QR invalide") || message.startsWith("Ce navigateur") || message.startsWith("L’accès")
      ? styles.error
      : "";

  return (
    <main className={styles["scan-page"]}>
      <header className={styles["scan-topbar"]}>
        <Link href="/" className={styles["scan-brand"]}>
          <img src="https://kelosocial.sirv.com/logoid.png" alt="" />
          <span>Kelo ID</span>
        </Link>
        <Link href="/" className={styles["scan-back"]}>← Mon espace</Link>
      </header>

      <section className={styles["scan-heading"]}>
        <span className={styles["scan-kicker"]}>Scanner sécurisé</span>
        <h1>Scannez avec Kelo ID</h1>
        <p>Scannez les QR codes de Kelo Social ou de Kelo PDS. Pour une connexion à Kelo PDS, les informations de l’application s’affichent et vous devez confirmer explicitement avec « Autoriser ».</p>
      </section>

      <section className={styles["scan-card"]}>
        <div className={`${styles["scan-camera"]} ${scanning ? styles["is-live"] : ""}`}>
          <video ref={videoRef} muted playsInline aria-label="Aperçu de la caméra" />
          <div className={styles["scan-camera-label"]}><i />{scanning ? "Caméra active" : processing ? "Lecture en cours" : "Zone de lecture"}</div>
          <div className={styles["scan-camera-shade"]}>
            <div className={styles["scan-frame"]}>
              {scanning && <div className={styles["scan-sweep"]} />}
            </div>
          </div>
          {!scanning && (
            <div className={styles["scan-placeholder"]}>
              <div className={styles["scan-camera-icon"]}>⌗</div>
              <strong>{processing ? "Analyse du QR code…" : "Prêt à scanner"}</strong>
              <span>{processing ? "Veuillez patienter quelques secondes." : "Placez le QR code au centre du cadre, à bonne distance."}</span>
            </div>
          )}
          {scanning && <div className={styles["scan-camera-bottom"]}><span>Maintenez le QR code dans le cadre</span></div>}
        </div>

        <button className={`btn primary full ${styles["scan-primary"]}`} onClick={startScanner} disabled={scanning || processing}>
          {processing ? "Traitement du QR…" : scanning ? "Recherche du QR en cours…" : "⌗  Ouvrir le scanner"}
        </button>

        <div className={styles["scan-steps"]}>
          <div className={styles["scan-step"]}><b>1</b><span>Affichez le QR sur Kelo Social ou Kelo PDS</span></div>
          <div className={styles["scan-step"]}><b>2</b><span>Scannez avec votre téléphone</span></div>
          <div className={styles["scan-step"]}><b>3</b><span>Retrouvez votre session</span></div>
        </div>

        {message && <div className={`${styles["scan-feedback"]} ${messageTone}`} role="status" aria-live="polite">{message}</div>}

        {challenge && purpose === "kelo_pds_oauth" && (
          <section className={styles["scan-confirm"]}>
            <h2>Autoriser la connexion à {oauthDetails?.clientName || "cette application"} ?</h2>
            <p>Vous allez autoriser cette application à se connecter à votre compte AT Protocol hébergé sur Kelo PDS. Vérifiez attentivement l’application avant de continuer.</p>
            <p><strong>Compte Kelo PDS :</strong> {oauthDetails?.accountHandle || "Compte Kelo PDS"}</p>
            {oauthDetails?.accountDid && <p><strong>DID :</strong> {oauthDetails.accountDid}</p>}
            <p><strong>Application :</strong> {oauthDetails?.clientName || "Application inconnue"}</p>
            <p><strong>Identifiant du client :</strong> {oauthDetails?.clientId || "Non communiqué"}</p>
            <p><strong>Autorisations demandées :</strong> {oauthDetails?.scope || "atproto"}</p>
            {oauthDetails?.loginHint && <p><strong>Compte demandé :</strong> {oauthDetails.loginHint}</p>}
            <div className={styles["scan-confirm-actions"]}>
              <button className="btn primary full" onClick={() => void confirmChallenge("approve", Boolean(oauthManualCode))} disabled={processing}>
                {processing ? "Autorisation…" : "Autoriser"}
              </button>
              <button className="btn secondary full" onClick={() => void confirmChallenge("deny", Boolean(oauthManualCode))} disabled={processing}>
                Refuser
              </button>
            </div>
          </section>
        )}

        {challenge && purpose === "kelo_social_verification" && (
          <section className={styles["scan-confirm"]}>
            <h2>Confirmer la liaison de vérification</h2>
            <p>Vous êtes sur le point de lier votre statut Kelo ID à Kelo Social. Confirmez uniquement si vous avez lancé cette demande vous-même sur Kelo Social.</p>
            <div className={styles["scan-confirm-actions"]}>
              <button className="btn primary full" onClick={() => void confirmChallenge()} disabled={processing}>
                {processing ? "Confirmation…" : "Confirmer la liaison"}
              </button>
              <button className="btn secondary full" onClick={() => { setChallenge(""); setPurpose(null); setMessage(""); }}>
                Annuler
              </button>
            </div>
          </section>
        )}


        <section className={styles["scan-code-login"]}>
          <div className={styles["scan-code-heading"]}>
            <span>Connexion sans QR</span>
            <h2>Vous avez un code de connexion ?</h2>
            <p>Saisissez le code à usage unique affiché sous le QR de Kelo PDS ou le code de connexion de Kelo Social. Kelo ID détecte automatiquement son origine.</p>
          </div>
          <label htmlFor="kelo-login-code">Code de connexion</label>
          <input
            id="kelo-login-code"
            value={loginCode}
            onChange={(event) => setLoginCode(event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 14))}
            placeholder="ABCD-EFGH-JKLM"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={approvingCode}
          />
          <button
            className="btn primary full"
            type="button"
            onClick={() => void approveLoginCode()}
            disabled={approvingCode || !loginCode.trim()}
          >
            {approvingCode ? "Vérification…" : "Valider le code et me connecter"}
          </button>
          <p className={styles["scan-code-hint"]}>Les codes Kelo PDS expirent après cinq minutes et ne sont utilisables qu’une seule fois. Les codes Kelo Social conservent leur fonctionnement actuel.</p>
        </section>

        <details className={styles["scan-manual"]}>
          <summary>Le scanner ne fonctionne pas ? Saisir le QR manuellement</summary>
          <div className={styles["scan-manual-body"]}>
            <label htmlFor="challenge" className="muted">Collez le contenu ou le lien du QR code</label>
            <input
              id="challenge"
              value={challenge}
              onChange={(event) => { setChallenge(event.target.value); setPurpose(null); setOauthDetails(null); setMessage(""); }}
              placeholder="Lien ou identifiant du QR"
              autoComplete="off"
              inputMode="url"
            />
            {challenge && !purpose && (
              <button className="btn secondary full" type="button" disabled={processing} onClick={() => void processChallenge(challenge)}>
                Lire ce QR
              </button>
            )}
          </div>
        </details>
      </section>

      <p className={styles["scan-privacy"]}>Votre caméra sert uniquement à lire le QR code. Aucune photo ni vidéo n’est enregistrée par cet écran.</p>
    </main>
  );
}
