"use client";

import { useEffect, useState } from "react";
import styles from "./KeloIdNotifications.module.css";

declare global {
  interface Window {
    KeloAndroidNotifications?: {
      notify: (title: string, body: string, url?: string | null) => void;
      setSubjectDid: (did: string) => void;
      getFcmToken?: () => string;
    };
    KeloIDRegisterFcmToken?: (token: string) => void;
  }
}

type NotificationItem = { id: string; title: string; body: string; url?: string | null; kind: string; created_at: string };

export default function KeloIdNotifications() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [isAndroidApp, setIsAndroidApp] = useState(false);
  const [open, setOpen] = useState(false);
  const [lastSeen, setLastSeen] = useState<string | null>(null);

  useEffect(() => {
    const android = Boolean(window.KeloAndroidNotifications);
    setIsAndroidApp(android);
    if ("Notification" in window) setPermission(Notification.permission);

    window.KeloIDRegisterFcmToken = (token: string) => {
      if (!android || !token) return;
      fetch("/api/push/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, platform: "android" }),
      }).catch(() => undefined);
    };

    const syncAndroidPushRegistration = async () => {
      if (!android) return;
      const response = await fetch("/api/session", { cache: "no-store" });
      const data = await response.json();
      if (!data?.did) return;
      window.KeloAndroidNotifications?.setSubjectDid(String(data.did));
      const token = window.KeloAndroidNotifications?.getFcmToken?.();
      if (token) window.KeloIDRegisterFcmToken?.(token);
    };

    syncAndroidPushRegistration().catch(() => undefined);

    const openHandler = () => setOpen(true);
    window.addEventListener("kelo-id-open-notifications", openHandler);
    return () => {
      window.removeEventListener("kelo-id-open-notifications", openHandler);
      delete window.KeloIDRegisterFcmToken;
    };
  }, []);

  async function load(silent = false) {
    if (window.KeloAndroidNotifications) {
      const sessionResponse = await fetch("/api/session", { cache: "no-store" }).catch(() => null);
      const session = await sessionResponse?.json().catch(() => null);
      if (session?.did) {
        window.KeloAndroidNotifications.setSubjectDid(String(session.did));
        const token = window.KeloAndroidNotifications.getFcmToken?.();
        if (token) window.KeloIDRegisterFcmToken?.(token);
      }
    }

    const response = await fetch("/api/notifications", { cache: "no-store" });
    if (!response.ok) return;
    const data = await response.json();
    const next: NotificationItem[] = data.notifications || [];
    setItems(next);

    const newest = next[0];
    if (!newest) return;

    if (!silent && lastSeen && newest.id !== lastSeen) {
      if (window.KeloAndroidNotifications) {
        window.KeloAndroidNotifications.notify(newest.title, newest.body, newest.url);
      } else if (permission === "granted") {
        const notification = new Notification(newest.title, { body: newest.body, icon: "https://kelosocial.sirv.com/logoid.png", tag: `kelo-id-${newest.id}` });
        notification.onclick = () => { window.focus(); if (newest.url) window.location.href = newest.url; };
      }
    }

    if (newest.id !== lastSeen) setLastSeen(newest.id);
  }

  useEffect(() => {
    load(true).catch(() => undefined);
    const timer = window.setInterval(() => load(false).catch(() => undefined), 30000);
    return () => window.clearInterval(timer);
  }, [lastSeen, permission]);

  async function enableNotifications() {
    if (!("Notification" in window)) return;
    setPermission(await Notification.requestPermission());
  }

  async function markRead(id: string) {
    await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notificationId: id }) }).catch(() => undefined);
    setItems((current) => current.filter((item) => item.id !== id));
  }

  return (
    <>
      {permission === "default" && !isAndroidApp && (
        <div className={styles.permissionPrompt}>
          <div><strong>Rester informé avec Kelo ID</strong><div style={{ opacity: .78, marginTop: 3 }}>Autorisez les notifications pour recevoir les informations importantes.</div></div>
          <button type="button" onClick={enableNotifications} style={{ border: 0, borderRadius: 12, padding: "10px 16px", fontWeight: 800, cursor: "pointer" }}>Autoriser</button>
        </div>
      )}
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Notifications Kelo ID" style={{ position: "fixed", inset: 0, zIndex: 1100, background: "rgba(15,12,25,.45)", display: "grid", placeItems: "center", padding: 20 }} onClick={() => setOpen(false)}>
          <section className="card grid" style={{ width: "min(620px,100%)", maxHeight: "80vh", overflow: "auto" }} onClick={(event) => event.stopPropagation()}>
            <div className="actions" style={{ justifyContent: "space-between" }}><h2 style={{ margin: 0 }}>Notifications</h2><button type="button" className="btn" onClick={() => setOpen(false)}>Fermer</button></div>
            {items.length === 0 ? <p className="muted">Aucune notification.</p> : items.map((item) => <article key={item.id} className="notice"><h3>{item.title}</h3><p>{item.body}</p><div className="actions">{item.url && <a className="btn primary" href={item.url} onClick={() => markRead(item.id)}>Ouvrir</a>}<button type="button" className="btn" onClick={() => markRead(item.id)}>Marquer comme lu</button></div></article>)}
          </section>
        </div>
      )}
    </>
  );
}
