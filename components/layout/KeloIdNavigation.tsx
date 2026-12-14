"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./KeloIdNavigation.module.css";

const HIDDEN_ROUTES = ["/login", "/verify", "/authorize"];
function Icon({ children }: { children: React.ReactNode }) { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={children as string} /></svg>; }
function HomeIcon(){return <Icon>M3 10.8 12 3l9 7.8v9.7a.5.5 0 0 1-.5.5H15v-6H9v6H3.5a.5.5 0 0 1-.5-.5z</Icon>}
function NotificationIcon(){return <Icon>M12 22a2.5 2.5 0 0 0 2.35-1.65h-4.7A2.5 2.5 0 0 0 12 22m7-5.5-1.55-1.75V10a5.46 5.46 0 0 0-4.25-5.33V3.5a1.2 1.2 0 1 0-2.4 0v1.17A5.46 5.46 0 0 0 6.55 10v4.75L5 16.5v1.25h14z</Icon>}
function CameraIcon(){return <Icon>M8.3 5 9.7 3h4.6l1.4 2H20a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm3.7 3.2a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.6m0 2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6</Icon>}
function SettingsIcon(){return <Icon>M19.4 13a7.7 7.7 0 0 0 .1-1 7.7 7.7 0 0 0-.1-1l2-1.5-2-3.4-2.4 1a8 8 0 0 0-1.7-1L15 3h-4l-.3 3.1a8 8 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.5a7.7 7.7 0 0 0 .1 1 7.7 7.7 0 0 0-.1 1l-2 1.5 2 3.4 2.4-1a8 8 0 0 0 1.7 1L11 21h4l.3-3.1a8 8 0 0 0 1.7-1l2.4 1 2.4 1 2-3.4zM13 15.5A3.5 3.5 0 1 1 13 8a3.5 3.5 0 0 1 0 7.5</Icon>}
function LogoutIcon(){return <Icon>M4 3h8v2H6v14h6v2H4zm12.6 4.6L21 12l-4.4 4.4-1.4-1.4 2-2H9v-2h8.2l-2-2z</Icon>}

function NotificationButton({ mobile = false }: { mobile?: boolean }) {
  const openNotifications = () => window.dispatchEvent(new CustomEvent("kelo-id-open-notifications"));
  if (mobile) {
    return <button type="button" className="kelo-id-nav-item" aria-label="Ouvrir les notifications" onClick={openNotifications}>
      <NotificationIcon/><span>Notifications</span>
    </button>;
  }
  return <button type="button" className={styles.desktopItem} aria-label="Ouvrir les notifications" onClick={openNotifications}>
    <span className={styles.icon}><NotificationIcon/></span><span>Notifications</span>
  </button>;
}

export default function KeloIdNavigation(){
  const pathname=usePathname();
  if(HIDDEN_ROUTES.some((route)=>pathname===route||pathname.startsWith(`${route}/`)))return null;
  const isActive=(href:string)=>href==="/"?pathname==="/":pathname===href||pathname.startsWith(`${href}/`);
  return <>
    <aside className={styles.desktopNav} aria-label="Navigation Kelo ID sur ordinateur">
      <Link href="/" className={styles.brand} aria-label="Kelo ID - Accueil"><img src="https://kelosocial.sirv.com/logoid.png" alt=""/><div><strong>Kelo ID</strong><span>Identité numérique</span></div></Link>
      <div className={styles.desktopSectionLabel}>Navigation</div>
      <nav className={styles.desktopLinks}>
        <Link href="/" className={`${styles.desktopItem} ${isActive("/")?styles.active:""}`}><span className={styles.icon}><HomeIcon/></span><span>Accueil</span></Link>
        <NotificationButton />
        <Link href="/scan" className={`${styles.desktopItem} ${styles.scanItem} ${isActive("/scan")?styles.active:""}`}><span className={styles.icon}><CameraIcon/></span><span>Scanner un QR code</span></Link>
        <Link href="/settings" className={`${styles.desktopItem} ${isActive("/settings")?styles.active:""}`}><span className={styles.icon}><SettingsIcon/></span><span>Paramètres</span></Link>
      </nav>
      <div className={styles.desktopFooter}><div className={styles.securityNote}><span className={styles.securityDot}/><div><strong>Connexion sécurisée</strong><small>Kelo ID protège votre identité.</small></div></div><form action="/api/auth/logout" method="post"><button type="submit" className={styles.logoutButton}><LogoutIcon/><span>Se déconnecter</span></button></form></div>
    </aside>
    <nav className={`kelo-id-nav ${styles.mobileNav}`} aria-label="Navigation Kelo ID">
      <Link href="/" className={`kelo-id-nav-item ${isActive("/")?"active":""}`}><HomeIcon/><span>Accueil</span></Link>
      <NotificationButton mobile />
      <Link href="/scan" className={`kelo-id-scan-button ${isActive("/scan")?"active":""}`} aria-label="Scanner un QR code"><CameraIcon/><span>Scanner</span></Link>
      <Link href="/settings" className={`kelo-id-nav-item ${isActive("/settings")?"active":""}`}><SettingsIcon/><span>Paramètres</span></Link>
      <form action="/api/auth/logout" method="post" className="kelo-id-nav-form"><button type="submit" className="kelo-id-nav-item"><LogoutIcon/><span>Quitter</span></button></form>
    </nav>
  </>;
}
