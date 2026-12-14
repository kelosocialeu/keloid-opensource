import { NextResponse } from "next/server";

const MAX_TEXTS = 120;
const MAX_TOTAL_CHARS = 12000;
const CONCURRENCY = 8;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CACHE_MAX = 5000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const globalRate = globalThis as typeof globalThis & { __keloIdI18nRate?: Map<string, { count: number; resetAt: number }> };
const rateStore = globalRate.__keloIdI18nRate ?? new Map();
globalRate.__keloIdI18nRate = rateStore;

type CacheEntry = { value: string; createdAt: number };
const globalStore = globalThis as typeof globalThis & { __keloIdI18nCache?: Map<string, CacheEntry> };
const translationCache = globalStore.__keloIdI18nCache ?? new Map<string, CacheEntry>();
globalStore.__keloIdI18nCache = translationCache;

function googleLocale(locale: string) {
  if (locale === "fil") return "tl";
  if (locale.toLowerCase() === "zh-cn") return "zh-CN";
  return locale;
}

function hashText(input: string) {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

function allowedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return url.protocol === "https:" && (url.hostname === "kelo-id.eu" || url.hostname === "www.kelo-id.eu");
  } catch { return false; }
}

function rateLimited(request: Request) {
  const key = clientIp(request); const now = Date.now(); const current = rateStore.get(key);
  if (!current || now >= current.resetAt) { rateStore.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS }); return false; }
  current.count += 1; return current.count > RATE_LIMIT_MAX;
}

function cacheKey(text: string, locale: string) {
  return `${locale}:${hashText(text)}`;
}

function readCache(text: string, locale: string) {
  const key = cacheKey(text, locale);
  const entry = translationCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
    translationCache.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache(text: string, locale: string, value: string) {
  if (translationCache.size >= CACHE_MAX) {
    const oldest = translationCache.keys().next().value as string | undefined;
    if (oldest) translationCache.delete(oldest);
  }
  translationCache.set(cacheKey(text, locale), { value, createdAt: Date.now() });
}

function protectTokens(text: string) {
  const values: string[] = [];
  const protectedText = text.replace(/https?:\/\/[^\s]+|@[A-Za-z0-9._:-]+|#[\p{L}\p{N}_-]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/gu, (token) => {
    const index = values.push(token) - 1;
    return `KELOIDTOKEN${index}X`;
  });
  return { protectedText, values };
}

function restoreTokens(text: string, values: string[]) {
  return text.replace(/KELOIDTOKEN(\d+)X/g, (match, indexValue) => {
    const index = Number(indexValue);
    return Number.isInteger(index) && values[index] ? values[index] : match;
  });
}

async function translateText(text: string, locale: string) {
  const cached = readCache(text, locale);
  if (cached) return cached;

  const { protectedText, values } = protectTokens(text);
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", "fr");
  url.searchParams.set("tl", googleLocale(locale));
  url.searchParams.set("dt", "t");
  url.searchParams.set("q", protectedText);

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      Accept: "application/json",
      "User-Agent": "KeloID-Runtime-I18n/3.0 (+https://kelo-id.eu)",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) throw new Error(`Translation provider returned HTTP ${response.status}`);

  const data = await response.json();
  const rows = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
  const raw = rows
    .map((row: unknown) => (Array.isArray(row) && typeof row[0] === "string" ? row[0] : ""))
    .join("")
    .trim();

  const translated = restoreTokens(raw || text, values);
  writeCache(text, locale, translated);
  return translated;
}

async function translateAll(texts: string[], locale: string) {
  const translations = new Array<string>(texts.length);
  let cursor = 0;

  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= texts.length) return;
      try {
        translations[index] = await translateText(texts[index], locale);
      } catch (error) {
        console.warn(`[i18n] translation failed for item ${index} (${locale})`, error);
        translations[index] = texts[index];
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, texts.length) }, () => worker()));
  return translations;
}

export async function POST(request: Request) {
  try {
    if (!allowedOrigin(request)) return NextResponse.json({ error: "Origine non autorisée" }, { status: 403 });
    if (rateLimited(request)) return NextResponse.json({ error: "Trop de demandes de traduction" }, { status: 429 });
    const body = await request.json() as { locale?: unknown; texts?: unknown };
    const locale = typeof body.locale === "string" ? body.locale.trim() : "";
    const texts = Array.isArray(body.texts)
      ? body.texts.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
      : [];

    if (!locale || locale === "fr") return NextResponse.json({ translations: texts });
    if (!/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/.test(locale)) return NextResponse.json({ error: "Locale invalide" }, { status: 400 });
    if (!texts.length || texts.length > MAX_TEXTS) return NextResponse.json({ error: "Liste de textes invalide" }, { status: 400 });

    const totalChars = texts.reduce((sum, text) => sum + text.length, 0);
    if (totalChars > MAX_TOTAL_CHARS) return NextResponse.json({ error: "Trop de texte à traduire" }, { status: 413 });

    const translations = await translateAll(texts, locale);
    return NextResponse.json({ translations }, {
      headers: { "Cache-Control": "private, no-store", Vary: "Origin" },
    });
  } catch (error) {
    console.error("Kelo ID runtime translation failed", error);
    return NextResponse.json({ error: "Traduction temporairement indisponible" }, { status: 502 });
  }
}
