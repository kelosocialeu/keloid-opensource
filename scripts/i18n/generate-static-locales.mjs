import fs from "node:fs";
import path from "node:path";

const SOURCE_FILE = path.join("public", "locales", "fr.json");
const OUTPUT_DIR = path.join("public", "locales");
const SOURCE_LOCALE = "fr";
const DELIMITER = "⟦§§KID6F2D§§⟧";
const MAX_CHARS = 8500;
const MAX_ITEMS = 48;
const REQUEST_DELAY_MS = Number(process.env.I18N_REQUEST_DELAY_MS || 450);

const TARGETS = [
  "en", "zh-CN", "hi", "es", "ar", "bn", "pt", "ru", "ur", "id", "de", "ja", "sw", "mr", "te",
  "tr", "ta", "vi", "ko", "fa", "ha", "it", "th", "gu", "pl", "uk", "pa", "ml", "kn", "or", "my",
  "nl", "ro", "el", "cs", "hu", "sv", "az", "uz", "am", "so", "ne", "si", "km", "lo", "fil", "ms",
  "jv", "su", "yo", "ig", "zu", "xh", "rw", "mg", "af", "he", "bg", "sr", "hr", "sk", "da", "fi",
  "no", "lt", "lv", "et", "sl", "bs", "sq", "mk", "ka", "hy", "kk", "ky", "tg", "tk", "mn", "ca"
];

const FRENCH_SOURCE = /[àâäçéèêëîïôöùûüÿœæ]|\b(?:le|la|les|un|une|des|du|de|au|aux|avec|sans|pour|votre|vous|nous|notre|cette|ce|ces|est|sont|sera|seront|connexion|vérification|identité|compte|données|confidentialité|conditions|continuer|annuler|confirmer|valider|télécharger|scanner|retour|accueil|organisation|entreprise|association|institution|université|média|mot de passe|langue|région|automatique|sécurité|demande|document|naissance|nationalité)\b/i;

const only = (process.env.ONLY_LOCALES || "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const locales = only.length ? TARGETS.filter((locale) => only.includes(locale)) : TARGETS;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function googleLocale(locale) {
  return locale === "fil" ? "tl" : locale;
}

function readJson(file, fallback = {}) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function makeChunks(items) {
  const chunks = [];
  let current = [];
  let chars = 0;
  for (const item of items) {
    const cost = item.length + DELIMITER.length + 2;
    if (current.length && (current.length >= MAX_ITEMS || chars + cost > MAX_CHARS)) {
      chunks.push(current);
      current = [];
      chars = 0;
    }
    current.push(item);
    chars += cost;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

async function googleTranslate(text, locale, attempt = 0) {
  const params = new URLSearchParams();
  params.set("client", "gtx");
  params.set("sl", SOURCE_LOCALE);
  params.set("tl", googleLocale(locale));
  params.set("dt", "t");
  params.set("q", text);

  const response = await fetch("https://translate.googleapis.com/translate_a/single", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      "User-Agent": "KeloID-Static-I18n/1.0",
    },
    body: params,
  });

  if (!response.ok) {
    if ((response.status === 429 || response.status >= 500) && attempt < 5) {
      const wait = Math.min(30000, 1800 * (2 ** attempt));
      console.warn(`[${locale}] translation HTTP ${response.status}; retry in ${wait} ms`);
      await sleep(wait);
      return googleTranslate(text, locale, attempt + 1);
    }
    throw new Error(`Google Translate returned HTTP ${response.status}`);
  }

  const data = await response.json();
  const rows = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
  return rows.map((row) => Array.isArray(row) && typeof row[0] === "string" ? row[0] : "").join("");
}

async function translateBatch(batch, locale) {
  if (batch.length === 1) {
    const result = await googleTranslate(batch[0], locale);
    await sleep(REQUEST_DELAY_MS);
    return [result || batch[0]];
  }

  const joined = batch.join(`\n${DELIMITER}\n`);
  const result = await googleTranslate(joined, locale);
  await sleep(REQUEST_DELAY_MS);
  const escapedDelimiter = DELIMITER.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = result.split(new RegExp(`\\s*${escapedDelimiter}\\s*`, "g"));
  if (parts.length === batch.length) return parts.map((value, index) => value.trim() || batch[index]);

  console.warn(`[${locale}] batch separator changed (${parts.length}/${batch.length}); falling back to phrase-by-phrase for this chunk.`);
  const translated = [];
  for (const phrase of batch) {
    try {
      translated.push((await googleTranslate(phrase, locale)).trim() || phrase);
    } catch (error) {
      console.warn(`[${locale}] phrase fallback failed: ${error instanceof Error ? error.message : error}`);
      translated.push(phrase);
    }
    await sleep(Math.max(REQUEST_DELAY_MS, 650));
  }
  return translated;
}

const source = readJson(SOURCE_FILE);
const entries = Object.entries(source);
if (!entries.length) {
  console.error("No French source strings found. Run extract-source.mjs first.");
  process.exit(1);
}

fs.mkdirSync(OUTPUT_DIR, { recursive: true });
let failures = 0;

for (const locale of locales) {
  const file = path.join(OUTPUT_DIR, `${locale}.json`);
  const existing = readJson(file);
  const missing = entries.filter(([key, sourceValue]) => {
    const translated = existing[key];
    if (typeof translated !== "string" || !translated.trim()) return true;
    // The very first generator revision could have written the French source as
    // a fallback after an interrupted request. Detect obvious French remnants
    // and repair them on subsequent runs.
    return translated.trim() === String(sourceValue).trim() && FRENCH_SOURCE.test(String(sourceValue));
  });

  if (!missing.length) {
    console.log(`[${locale}] already complete (${entries.length} strings).`);
    continue;
  }

  console.log(`[${locale}] translating ${missing.length}/${entries.length} strings...`);
  const phrases = missing.map(([, value]) => value);
  const chunks = makeChunks(phrases);
  const translatedValues = [];
  let localeFailed = false;

  for (let index = 0; index < chunks.length; index++) {
    try {
      const translated = await translateBatch(chunks[index], locale);
      translatedValues.push(...translated);
      console.log(`[${locale}] chunk ${index + 1}/${chunks.length} complete.`);
    } catch (error) {
      console.error(`[${locale}] chunk ${index + 1}/${chunks.length} failed:`, error instanceof Error ? error.message : error);
      localeFailed = true;
      break;
    }
  }

  const next = { ...existing };
  translatedValues.forEach((value, index) => {
    const [key, sourceValue] = missing[index];
    next[key] = value?.trim() || sourceValue;
  });

  const ordered = Object.fromEntries(
    entries
      .filter(([key]) => typeof next[key] === "string" && next[key].trim())
      .map(([key]) => [key, next[key]])
  );
  fs.writeFileSync(file, `${JSON.stringify(ordered, null, 2)}\n`, "utf8");

  if (localeFailed || translatedValues.length !== missing.length) {
    failures += 1;
    console.warn(`[${locale}] saved partial progress (${translatedValues.length}/${missing.length} new strings).`);
  } else {
    console.log(`[${locale}] complete.`);
  }
}

if (failures) {
  console.warn(`${failures} locale(s) remain incomplete; successful progress has been written and can be resumed next run.`);
}
