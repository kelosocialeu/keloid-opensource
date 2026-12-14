import fs from "node:fs";
import path from "node:path";

const DIR = path.join("public", "locales");
const source = JSON.parse(fs.readFileSync(path.join(DIR, "fr.json"), "utf8"));
const sourceKeys = Object.keys(source);
const targets = [
  "en", "zh-CN", "hi", "es", "ar", "bn", "pt", "ru", "ur", "id", "de", "ja", "sw", "mr", "te",
  "tr", "ta", "vi", "ko", "fa", "ha", "it", "th", "gu", "pl", "uk", "pa", "ml", "kn", "or", "my",
  "nl", "ro", "el", "cs", "hu", "sv", "az", "uz", "am", "so", "ne", "si", "km", "lo", "fil", "ms",
  "jv", "su", "yo", "ig", "zu", "xh", "rw", "mg", "af", "he", "bg", "sr", "hr", "sk", "da", "fi",
  "no", "lt", "lv", "et", "sl", "bs", "sq", "mk", "ka", "hy", "kk", "ky", "tg", "tk", "mn", "ca"
];

let incomplete = 0;
for (const locale of targets) {
  const file = path.join(DIR, `${locale}.json`);
  if (!fs.existsSync(file)) {
    console.error(`[${locale}] missing file`);
    incomplete += 1;
    continue;
  }
  let dictionary;
  try {
    dictionary = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    console.error(`[${locale}] invalid JSON:`, error instanceof Error ? error.message : error);
    incomplete += 1;
    continue;
  }
  const missing = sourceKeys.filter((key) => typeof dictionary[key] !== "string" || !dictionary[key].trim());
  if (missing.length) {
    console.error(`[${locale}] ${missing.length} missing string(s)`);
    incomplete += 1;
  } else {
    console.log(`[${locale}] complete: ${sourceKeys.length}/${sourceKeys.length}`);
  }
}

if (incomplete) {
  console.error(`${incomplete} locale(s) incomplete.`);
  process.exit(1);
}
console.log(`All 80 Kelo ID interface languages are complete (${sourceKeys.length} source strings).`);
