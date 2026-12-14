import fs from "node:fs";
import path from "node:path";

const ROOTS = ["app", "components"];
const OUTPUT = path.join("public", "locales", "fr.json");

const FRENCH_HINT = /\b(?:accueil|connexion|connecter|déconnexion|déconnecter|inscription|compte|vérification|vérifier|identité|document|carte|naissance|nationalité|continuer|suivant|précédent|retour|annuler|confirmer|valider|envoyer|scanner|télécharger|ouvrir|fermer|supprimer|modifier|enregistrer|mot de passe|adresse|email|e-mail|nom|prénom|organisation|entreprise|association|institution|université|média|personne|humain|sécurité|confidentialité|conditions|données|autoriser|refuser|demande|statut|méthode|application|téléphone|appareil|caméra|photo|vidéo|code|valable|expiré|erreur|réessayer|chargement|en cours|bienvenue|profil|paramètres|langue|automatique|région|français|retour|ouvrir|liaison|lier|déjà|nouveau|choisir|sélectionner|obligatoire|facultatif|minimum|maximum|votre|vous|nous|notre|cette|ceci|pour|avec|sans|depuis|avant|après|lorsque|cliquez|utilisez|permet|permettra|doit|doivent|peut|peuvent)\b/i;
const ACCENTED = /[àâäçéèêëîïôöùûüÿœæ]/i;
const UI_SHORT = new Set([
  "Oui", "Non", "OK", "Email", "E-mail", "Connexion", "Inscription", "Accueil", "Continuer",
  "Annuler", "Confirmer", "Valider", "Envoyer", "Scanner", "Télécharger", "Retour", "Fermer",
  "Supprimer", "Modifier", "Enregistrer", "Suivant", "Précédent", "Profil", "Paramètres", "Langue",
  "Entreprise", "Association", "Institution", "Université", "Média", "Organisation", "Erreur"
]);

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.(tsx|jsx)$/.test(entry.name) ? [full] : [];
  });
}

function decodeEntities(value) {
  return value
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function clean(value) {
  return decodeEntities(value).replace(/\s+/g, " ").trim();
}

function isTechnical(value) {
  if (!value || value.length < 2 || value.length > 1200) return true;
  if (/^(?:https?:\/\/|\/|\.\/|\.\.\/|@|#)/.test(value)) return true;
  if (/^[\w.-]+\.(?:tsx?|jsx?|css|json|sql|png|jpe?g|webp|svg)$/i.test(value)) return true;
  if (/^(?:GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)$/i.test(value)) return true;
  if (/^(?:use client|use server)$/i.test(value)) return true;
  if (/^(?:application|image|video|audio)\//i.test(value)) return true;
  if (/^(?:flex|grid|block|inline|hidden|fixed|absolute|relative|sticky)(?:\s|$)/.test(value)) return true;
  if (/(?:^|\s)(?:bg-|text-|border-|rounded-|shadow-|hover:|focus:|sm:|md:|lg:|xl:|2xl:|px-|py-|p-|m-|mt-|mb-|ml-|mr-|gap-|w-|h-|min-|max-|items-|justify-|font-|leading-|tracking-)/.test(value)) return true;
  if (/^[A-Za-z0-9_.:-]+$/.test(value) && !UI_SHORT.has(value)) return true;
  return false;
}

function add(set, raw, force = false) {
  const value = clean(raw);
  if (!value || isTechnical(value)) return;
  if (force || ACCENTED.test(value) || FRENCH_HINT.test(value) || UI_SHORT.has(value)) set.add(value);
}

const phrases = new Set();
for (const file of ROOTS.flatMap(walk)) {
  const source = fs.readFileSync(file, "utf8");

  // Text nodes written directly between JSX tags. This captures headings,
  // paragraphs, buttons, legal text and most static interface copy.
  for (const match of source.matchAll(/>([^<>{}]+)</g)) add(phrases, match[1], true);

  // User-facing attributes.
  for (const match of source.matchAll(/(?:placeholder|title|aria-label|alt)\s*=\s*["']([^"']+)["']/g)) {
    add(phrases, match[1], true);
  }

  // Literal expressions rendered in JSX, e.g. {"Continuer"}.
  for (const match of source.matchAll(/\{\s*["'`]([^"'`{}]+)["'`]\s*\}/g)) add(phrases, match[1], true);

  // Messages stored in state/errors/options. Keep only strings that strongly
  // look like French UI copy so paths, CSS classes and protocol values stay out.
  for (const match of source.matchAll(/["'`]([^"'`\n]{2,1200})["'`]/g)) add(phrases, match[1], false);
}

// Core labels that may be assembled dynamically and therefore are easy to miss
// during static extraction.
[
  "Kelo ID", "Se connecter", "Créer un compte", "Se déconnecter", "Vérifier mon identité",
  "Vérification personnelle", "Vérification d'une organisation", "Vérification NFC",
  "Scanner un QR code", "Lier Kelo Social", "Télécharger l'application Kelo ID",
  "Automatique (région)", "Langue de Kelo ID", "Chargement...", "Une erreur est survenue.",
  "Réessayer", "Retour à l'accueil", "Continuer", "Annuler", "Confirmer", "Valider"
].forEach((value) => phrases.add(value));

const sorted = [...phrases].sort((a, b) => a.localeCompare(b, "fr"));
const dictionary = Object.fromEntries(sorted.map((value) => [value, value]));
fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
fs.writeFileSync(OUTPUT, `${JSON.stringify(dictionary, null, 2)}\n`, "utf8");
console.log(`Kelo ID i18n source: ${sorted.length} French UI strings extracted.`);
