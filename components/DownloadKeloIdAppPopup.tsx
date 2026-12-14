"use client";

import { useEffect, useState } from "react";
import styles from "./DownloadKeloIdAppPopup.module.css";

const DISMISS_KEY = "keloid-download-popup-dismissed-at";
const WEEK = 7 * 24 * 60 * 60 * 1000;

export default function DownloadKeloIdAppPopup() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent || "";
    if (ua.includes("KeloIDAndroid/") || !window.matchMedia("(min-width: 768px)").matches) return;
    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || "0");
    if (dismissedAt && Date.now() - dismissedAt < WEEK) return;
    const timer = window.setTimeout(() => setVisible(true), 900);
    return () => window.clearTimeout(timer);
  }, []);

  function close() {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div className={styles.overlay} onClick={close} role="presentation">
      <section
        className={styles.popup}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="keloid-download-title"
      >
        <button className={styles.close} type="button" aria-label="Fermer" onClick={close}>
          <span aria-hidden="true">×</span>
        </button>

        <div className={styles.brandArea}>
          <div className={styles.logoWrap}>
            <img className={styles.logo} src="https://kelosocial.sirv.com/logoid.png" alt="Kelo ID" />
          </div>
          <span className={styles.badge}>Application Android</span>
        </div>

        <div className={styles.content}>
          <h2 id="keloid-download-title">Kelo ID est disponible sur Android</h2>
          <p className={styles.description}>
            Emportez votre identité Kelo ID avec vous et utilisez la vérification NFC sécurisée directement depuis votre téléphone Android.
          </p>

          <div className={styles.featureRow}>
            <span className={styles.featureIcon}>✓</span>
            <span>Vérification NFC sécurisée</span>
          </div>
          <div className={styles.featureRow}>
            <span className={styles.featureIcon}>✓</span>
            <span>Accès rapide à votre identité Kelo ID</span>
          </div>
        </div>

        <div className={styles.actions}>
          <a className={styles.primaryButton} href="/download/android" onClick={close}>
            Télécharger l’application
          </a>
          <button className={styles.secondaryButton} type="button" onClick={close}>
            Plus tard
          </button>
        </div>

        <p className={styles.note}>Version Android officielle distribuée directement par Kelo ID.</p>
      </section>
    </div>
  );
}
