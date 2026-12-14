export const KELO_ID_LANGUAGES = [
  ["fr", "Français"], ["en", "English"], ["zh-CN", "简体中文"], ["hi", "हिन्दी"],
  ["es", "Español"], ["ar", "العربية"], ["bn", "বাংলা"], ["pt", "Português"],
  ["ru", "Русский"], ["ur", "اردو"], ["id", "Bahasa Indonesia"], ["de", "Deutsch"],
  ["ja", "日本語"], ["sw", "Kiswahili"], ["mr", "मराठी"], ["te", "తెలుగు"],
  ["tr", "Türkçe"], ["ta", "தமிழ்"], ["vi", "Tiếng Việt"], ["ko", "한국어"],
  ["fa", "فارسی"], ["ha", "Hausa"], ["it", "Italiano"], ["th", "ไทย"],
  ["gu", "ગુજરાતી"], ["pl", "Polski"], ["uk", "Українська"], ["pa", "ਪੰਜਾਬੀ"],
  ["ml", "മലയാളം"], ["kn", "ಕನ್ನಡ"], ["or", "ଓଡ଼ିଆ"], ["my", "မြန်မာဘာသာ"],
  ["nl", "Nederlands"], ["ro", "Română"], ["el", "Ελληνικά"], ["cs", "Čeština"],
  ["hu", "Magyar"], ["sv", "Svenska"], ["az", "Azərbaycanca"], ["uz", "O‘zbekcha"],
  ["am", "አማርኛ"], ["so", "Soomaali"], ["ne", "नेपाली"], ["si", "සිංහල"],
  ["km", "ខ្មែរ"], ["lo", "ລາວ"], ["fil", "Filipino"], ["ms", "Bahasa Melayu"],
  ["jv", "Basa Jawa"], ["su", "Basa Sunda"], ["yo", "Yorùbá"], ["ig", "Igbo"],
  ["zu", "isiZulu"], ["xh", "isiXhosa"], ["rw", "Kinyarwanda"], ["mg", "Malagasy"],
  ["af", "Afrikaans"], ["he", "עברית"], ["bg", "Български"], ["sr", "Српски"],
  ["hr", "Hrvatski"], ["sk", "Slovenčina"], ["da", "Dansk"], ["fi", "Suomi"],
  ["no", "Norsk"], ["lt", "Lietuvių"], ["lv", "Latviešu"], ["et", "Eesti"],
  ["sl", "Slovenščina"], ["bs", "Bosanski"], ["sq", "Shqip"], ["mk", "Македонски"],
  ["ka", "ქართული"], ["hy", "Հայերեն"], ["kk", "Қазақша"], ["ky", "Кыргызча"],
  ["tg", "Тоҷикӣ"], ["tk", "Türkmençe"], ["mn", "Монгол"], ["ca", "Català"]
] as const;

export type KeloIdLocale = (typeof KELO_ID_LANGUAGES)[number][0];
export const DEFAULT_LOCALE: KeloIdLocale = "fr";
export const RTL_LOCALES = new Set<KeloIdLocale>(["ar", "ur", "fa", "he"]);
export const LANGUAGE_STORAGE_KEY = "keloid-language";
export const MANUAL_LANGUAGE_STORAGE_KEY = "keloid-language-manual";

const supported = new Set<string>(KELO_ID_LANGUAGES.map(([code]) => code));

export function isSupportedLocale(value: string | null | undefined): value is KeloIdLocale {
  return !!value && supported.has(value);
}

export function normalizeLocale(value: string | null | undefined): KeloIdLocale {
  if (!value) return DEFAULT_LOCALE;
  if (isSupportedLocale(value)) return value;
  const lower = value.toLowerCase();
  if (lower.startsWith("zh")) return "zh-CN";
  const base = lower.split(/[-_]/)[0];
  const match = KELO_ID_LANGUAGES.find(([code]) => code.toLowerCase() === base);
  return match?.[0] ?? DEFAULT_LOCALE;
}

export function translationLocale(locale: KeloIdLocale) {
  return locale === "fil" ? "tl" : locale;
}

const COUNTRY_LOCALE: Record<string, KeloIdLocale> = {
  BE: "fr", FR: "fr", MC: "fr", LU: "fr",
  GB: "en", IE: "en", US: "en", CA: "en", AU: "en", NZ: "en",
  ES: "es", MX: "es", AR: "es", CL: "es", CO: "es", PE: "es", VE: "es",
  PT: "pt", BR: "pt", DE: "de", AT: "de", CH: "de",
  NL: "nl", IT: "it", PL: "pl", CZ: "cs", SK: "sk", HU: "hu", RO: "ro",
  SE: "sv", DK: "da", FI: "fi", NO: "no", EE: "et", LV: "lv", LT: "lt",
  GR: "el", BG: "bg", HR: "hr", RS: "sr", SI: "sl", BA: "bs", AL: "sq", MK: "mk",
  UA: "uk", RU: "ru", TR: "tr", AZ: "az", GE: "ka", AM: "hy", KZ: "kk", KG: "ky",
  UZ: "uz", TJ: "tg", TM: "tk", MN: "mn",
  CN: "zh-CN", SG: "zh-CN", JP: "ja", KR: "ko", IN: "hi", PK: "ur", BD: "bn",
  ID: "id", MY: "ms", PH: "fil", VN: "vi", TH: "th", MM: "my", KH: "km", LA: "lo",
  IR: "fa", IL: "he", SA: "ar", AE: "ar", QA: "ar", KW: "ar", EG: "ar", MA: "ar", DZ: "ar", TN: "ar",
  ET: "am", SO: "so", KE: "sw", TZ: "sw", NG: "ha", GH: "en", ZA: "en", RW: "rw", MG: "mg"
};

const REGION_LOCALE: Record<string, Record<string, KeloIdLocale>> = {
  BE: { WLG: "fr", VLG: "nl" },
  CA: { QC: "fr" },
  ES: { CT: "ca" },
  IN: {
    WB: "bn", MH: "mr", TG: "te", AP: "te", TN: "ta", GJ: "gu", PB: "pa",
    KL: "ml", KA: "kn", OD: "or"
  },
  ZA: { KZN: "zu", EC: "xh", WC: "af", NC: "af" },
  CH: { GE: "fr", VD: "fr", NE: "fr", JU: "fr", TI: "it" }
};

export function localeFromCountry(country: string | null | undefined): KeloIdLocale | null {
  if (!country) return null;
  return COUNTRY_LOCALE[country.trim().toUpperCase()] ?? null;
}

export function localeFromGeo(
  country: string | null | undefined,
  region: string | null | undefined,
  browserLocale?: string | null
): KeloIdLocale | null {
  const countryCode = country?.trim().toUpperCase();
  const regionCode = region?.trim().toUpperCase();

  if (countryCode && regionCode) {
    const regional = REGION_LOCALE[countryCode]?.[regionCode];
    if (regional) return regional;
  }

  // Belgium/Switzerland/Canada can be multilingual. If the region is not
  // decisive, prefer a supported browser language before the country default.
  if (countryCode && ["BE", "CH", "CA"].includes(countryCode) && browserLocale) {
    const browser = normalizeLocale(browserLocale);
    if (browser !== DEFAULT_LOCALE || browserLocale.toLowerCase().startsWith("fr")) return browser;
  }

  return localeFromCountry(countryCode);
}
