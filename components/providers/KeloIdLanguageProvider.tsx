"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_LOCALE,
  LANGUAGE_STORAGE_KEY,
  MANUAL_LANGUAGE_STORAGE_KEY,
  RTL_LOCALES,
  isSupportedLocale,
  normalizeLocale,
  type KeloIdLocale,
} from "@/lib/i18n";

type TranslationDictionary = Record<string, string>;

type LanguageContextValue = {
  locale: KeloIdLocale;
  automatic: boolean;
  ready: boolean;
  setLanguage: (locale: KeloIdLocale | "auto") => Promise<void>;
};

const LanguageContext = createContext<LanguageContextValue>({
  locale: DEFAULT_LOCALE,
  automatic: true,
  ready: false,
  setLanguage: async () => {},
});

const textOriginals = new WeakMap<Text, string>();
const attributeOriginals = new WeakMap<Element, Map<string, string>>();
const dictionaryPromises = new Map<KeloIdLocale, Promise<TranslationDictionary>>();
const runtimeInFlight = new Map<KeloIdLocale, Promise<void>>();
const TRANSLATABLE_ATTRIBUTES = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP_TEXT_TAGS = new Set(["SCRIPT", "STYLE", "CODE", "PRE", "TEXTAREA", "INPUT"]);
const RUNTIME_DICTIONARY_PREFIX = "kelo-id:runtime-i18n:v3:";
const RUNTIME_DICTIONARY_MAX = 2500;

function shouldSkipElement(element: Element | null) {
  if (!element) return true;
  return !!element.closest("[data-no-translate], [translate='no'], [contenteditable='true']");
}

function shouldSkipTextNode(text: Text) {
  const parent = text.parentElement;
  return !parent || shouldSkipElement(parent) || SKIP_TEXT_TAGS.has(parent.tagName);
}

function looksLikeNonUiData(text: string) {
  const value = text.trim();
  if (!value) return true;
  if (/^(https?:\/\/|www\.|@)/i.test(value)) return true;
  if (/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(value)) return true;
  if (/^[A-Z0-9_-]{12,}$/.test(value)) return true;
  if (/^\+?[\d\s()./-]{7,}$/.test(value)) return true;
  return false;
}

function normalizeSource(source: string) {
  return source.replace(/\s+/g, " ").trim();
}

function isUsefulTranslation(source: string, translated: unknown) {
  if (typeof translated !== "string" || !translated.trim()) return false;
  const original = normalizeSource(source);
  const result = normalizeSource(translated);
  if (!original || !result) return false;
  if (original.localeCompare(result, undefined, { sensitivity: "accent" }) === 0) return false;
  return true;
}

function readRuntimeDictionary(locale: KeloIdLocale): TranslationDictionary {
  if (typeof window === "undefined" || locale === "fr") return {};
  try {
    const raw = localStorage.getItem(`${RUNTIME_DICTIONARY_PREFIX}${locale}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    const entries: Array<[string, string]> = [];
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!key.trim() || typeof value !== "string" || !value.trim()) continue;
      entries.push([key, value]);
    }

    return Object.fromEntries(entries.slice(-RUNTIME_DICTIONARY_MAX)) as TranslationDictionary;
  } catch {
    return {};
  }
}

function persistRuntimeDictionary(locale: KeloIdLocale, dictionary: TranslationDictionary) {
  if (typeof window === "undefined" || locale === "fr") return;
  try {
    const entries = Object.entries(dictionary).slice(-RUNTIME_DICTIONARY_MAX);
    localStorage.setItem(`${RUNTIME_DICTIONARY_PREFIX}${locale}`, JSON.stringify(Object.fromEntries(entries)));
  } catch {
  }
}

function collect(root: Node) {
  const texts: Text[] = [];
  const attributes: Array<{ element: Element; attribute: string; original: string }> = [];

  const visitElement = (element: Element) => {
    if (shouldSkipElement(element)) return;
    for (const attribute of TRANSLATABLE_ATTRIBUTES) {
      const value = element.getAttribute(attribute);
      if (!value || looksLikeNonUiData(value)) continue;
      let originals = attributeOriginals.get(element);
      if (!originals) {
        originals = new Map();
        attributeOriginals.set(element, originals);
      }
      if (!originals.has(attribute)) originals.set(attribute, value);
      attributes.push({ element, attribute, original: originals.get(attribute)! });
    }
  };

  const visitText = (text: Text) => {
    if (shouldSkipTextNode(text)) return;
    if (!textOriginals.has(text)) textOriginals.set(text, text.nodeValue ?? "");
    const original = textOriginals.get(text) ?? "";
    if (!looksLikeNonUiData(original)) texts.push(text);
  };

  if (root.nodeType === Node.TEXT_NODE) {
    visitText(root as Text);
    return { texts, attributes };
  }

  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) {
    return { texts, attributes };
  }

  if (root.nodeType === Node.ELEMENT_NODE) visitElement(root as Element);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let current: Node | null = walker.nextNode();
  while (current) {
    if (current.nodeType === Node.ELEMENT_NODE) visitElement(current as Element);
    if (current.nodeType === Node.TEXT_NODE) visitText(current as Text);
    current = walker.nextNode();
  }
  return { texts, attributes };
}

async function loadDictionary(locale: KeloIdLocale): Promise<TranslationDictionary> {
  if (locale === "fr") return {};
  const existing = dictionaryPromises.get(locale);
  if (existing) return existing;

  const promise = (async () => {
    const runtime = readRuntimeDictionary(locale);
    try {
      const response = await fetch(`/locales/${encodeURIComponent(locale)}.json`, { cache: "force-cache" });
      if (!response.ok) return runtime;
      const staticDictionary = (await response.json()) as TranslationDictionary;
      return { ...runtime, ...staticDictionary };
    } catch {
      return runtime;
    }
  })();

  dictionaryPromises.set(locale, promise);
  return promise;
}

function dictionaryValue(source: string, dictionary: TranslationDictionary) {
  const normalized = normalizeSource(source);
  return dictionary[source] ?? dictionary[normalized] ?? null;
}

function translatePreservingWhitespace(source: string, dictionary: TranslationDictionary) {
  const match = source.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match) return dictionaryValue(source, dictionary) ?? source;
  const [, leading, core, trailing] = match;
  if (!core) return source;
  return `${leading}${dictionaryValue(core, dictionary) ?? core}${trailing}`;
}

function missingSources(sources: string[], dictionary: TranslationDictionary) {
  const seen = new Set<string>();
  const missing: string[] = [];
  for (const source of sources) {
    const normalized = normalizeSource(source);
    const current = dictionaryValue(normalized, dictionary);
    if (!normalized || looksLikeNonUiData(normalized) || seen.has(normalized)) continue;
    if (current && isUsefulTranslation(normalized, current)) continue;
    seen.add(normalized);
    missing.push(normalized);
  }
  return missing;
}

function makeRuntimeChunks(items: string[]) {
  const chunks: string[][] = [];
  let current: string[] = [];
  let chars = 0;
  for (const item of items) {
    if (current.length && (current.length >= 60 || chars + item.length > 7000)) {
      chunks.push(current);
      current = [];
      chars = 0;
    }
    current.push(item);
    chars += item.length;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

async function translateChunkInBrowser(locale: KeloIdLocale, texts: string[]) {
  if (typeof window === "undefined" || !texts.length) return null;
  const browser = window as typeof window & {
    Translator?: {
      availability?: (options: { sourceLanguage: string; targetLanguage: string }) => Promise<string>;
      create?: (options: { sourceLanguage: string; targetLanguage: string }) => Promise<{ translate: (text: string) => Promise<string>; destroy?: () => void }>;
    };
  };
  const TranslatorApi = browser.Translator;
  if (!TranslatorApi?.availability || !TranslatorApi.create) return null;

  const targetLanguage = locale === "fil" ? "tl" : locale;
  try {
    const availability = await TranslatorApi.availability({ sourceLanguage: "fr", targetLanguage });
    if (availability === "unavailable") return null;
    const translator = await TranslatorApi.create({ sourceLanguage: "fr", targetLanguage });
    const translations: string[] = [];
    for (const text of texts) {
      const translated = await translator.translate(text);
      translations.push(typeof translated === "string" ? translated.trim() : "");
    }
    translator.destroy?.();
    return translations;
  } catch {
    return null;
  }
}

async function translateWithServer(locale: KeloIdLocale, texts: string[]) {
  const response = await fetch("/api/i18n/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ locale, texts }),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { translations?: unknown };
  return Array.isArray(data.translations) ? data.translations : null;
}

async function ensureRuntimeTranslations(locale: KeloIdLocale, sources: string[], dictionary: TranslationDictionary) {
  if (locale === "fr") return;
  const missing = missingSources(sources, dictionary);
  if (!missing.length) return;

  const previous = runtimeInFlight.get(locale);
  if (previous) await previous;

  const stillMissing = missingSources(sources, dictionary);
  if (!stillMissing.length) return;

  const task = (async () => {
    let changed = false;
    for (const texts of makeRuntimeChunks(stillMissing)) {
      try {
        const browserTranslations = await translateChunkInBrowser(locale, texts);
        const unresolved: string[] = [];

        texts.forEach((source, index) => {
          const translated = browserTranslations?.[index];
          if (isUsefulTranslation(source, translated)) {
            dictionary[source] = (translated as string).trim();
            changed = true;
          } else {
            unresolved.push(source);
          }
        });

        if (!unresolved.length) continue;
        const serverTranslations = await translateWithServer(locale, unresolved);
        unresolved.forEach((source, index) => {
          const translated = serverTranslations?.[index];
          if (isUsefulTranslation(source, translated)) {
            dictionary[source] = (translated as string).trim();
            changed = true;
          }
        });
      } catch (error) {
        console.warn(`Traduction Kelo ID indisponible pour ${locale}`, error);
      }
    }
    if (changed) persistRuntimeDictionary(locale, dictionary);
  })();

  runtimeInFlight.set(locale, task);
  try {
    await task;
  } finally {
    if (runtimeInFlight.get(locale) === task) runtimeInFlight.delete(locale);
  }
}

async function translateSubtree(root: Node, locale: KeloIdLocale) {
  const { texts, attributes } = collect(root);
  const dictionary = await loadDictionary(locale);

  if (locale !== "fr") {
    const sources = [
      ...texts.map((node) => textOriginals.get(node) ?? node.nodeValue ?? ""),
      ...attributes.map(({ original }) => original),
    ];
    await ensureRuntimeTranslations(locale, sources, dictionary);
  }

  texts.forEach((node) => {
    const original = textOriginals.get(node) ?? node.nodeValue ?? "";
    if (node.isConnected) node.nodeValue = locale === "fr" ? original : translatePreservingWhitespace(original, dictionary);
  });

  attributes.forEach(({ element, attribute, original }) => {
    if (!element.isConnected) return;
    element.setAttribute(attribute, locale === "fr" ? original : (dictionaryValue(original, dictionary) ?? original));
  });
}

function setLanguageCookie(value: KeloIdLocale | null) {
  if (value) {
    document.cookie = `keloid-language=${encodeURIComponent(value)}; Max-Age=31536000; Path=/; SameSite=Lax`;
  } else {
    document.cookie = "keloid-language=; Max-Age=0; Path=/; SameSite=Lax";
  }
}

async function loadRemotePreference(): Promise<KeloIdLocale | "auto" | null> {
  try {
    const response = await fetch("/api/i18n/preference", { cache: "no-store" });
    if (!response.ok) return null;
    const data = (await response.json()) as { language?: string | null };
    if (data.language === "auto") return "auto";
    return isSupportedLocale(data.language) ? data.language : null;
  } catch {
    return null;
  }
}

async function saveRemotePreference(language: KeloIdLocale | "auto") {
  try {
    await fetch("/api/i18n/preference", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language }),
    });
  } catch {}
}

export default function KeloIdLanguageProvider({
  children,
  initialLocale = DEFAULT_LOCALE,
  initialAutomatic = true,
}: {
  children: React.ReactNode;
  initialLocale?: KeloIdLocale;
  initialAutomatic?: boolean;
}) {
  const [locale, setLocale] = useState<KeloIdLocale>(initialLocale);
  const [automatic, setAutomatic] = useState(initialAutomatic);
  const [ready, setReady] = useState(false);
  const observerRef = useRef<MutationObserver | null>(null);
  const translatingRef = useRef(false);

  const applyLocale = useCallback(async (nextLocale: KeloIdLocale) => {
    setLocale(nextLocale);
    document.documentElement.lang = nextLocale;
    document.documentElement.dir = RTL_LOCALES.has(nextLocale) ? "rtl" : "ltr";
    translatingRef.current = true;
    try {
      await translateSubtree(document.body, nextLocale);
    } finally {
      translatingRef.current = false;
    }
  }, []);

  const detectAutomaticLocale = useCallback(async () => {
    let detected: KeloIdLocale | null = null;
    try {
      const response = await fetch("/api/i18n/locale", { cache: "no-store" });
      if (response.ok) {
        const data = (await response.json()) as { locale?: string | null };
        if (isSupportedLocale(data.locale)) detected = data.locale;
      }
    } catch {}
    if (!detected) detected = normalizeLocale(navigator.language);
    return detected;
  }, []);

  const setLanguage = useCallback(async (value: KeloIdLocale | "auto") => {
    if (value === "auto") {
      localStorage.removeItem(MANUAL_LANGUAGE_STORAGE_KEY);
      localStorage.removeItem(LANGUAGE_STORAGE_KEY);
      setLanguageCookie(null);
      setAutomatic(true);
      void saveRemotePreference("auto");
      await applyLocale(await detectAutomaticLocale());
      return;
    }

    localStorage.setItem(MANUAL_LANGUAGE_STORAGE_KEY, "1");
    localStorage.setItem(LANGUAGE_STORAGE_KEY, value);
    setLanguageCookie(value);
    setAutomatic(false);
    void saveRemotePreference(value);
    await applyLocale(value);
  }, [applyLocale, detectAutomaticLocale]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const manual = localStorage.getItem(MANUAL_LANGUAGE_STORAGE_KEY) === "1";
      const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      let selected: KeloIdLocale | "auto" | null = manual && isSupportedLocale(stored) ? stored : null;

      if (!selected) {
        const remote = await loadRemotePreference();
        if (remote) selected = remote;
      }

      if (cancelled) return;
      if (selected && selected !== "auto") {
        localStorage.setItem(MANUAL_LANGUAGE_STORAGE_KEY, "1");
        localStorage.setItem(LANGUAGE_STORAGE_KEY, selected);
        setLanguageCookie(selected);
        setAutomatic(false);
        await applyLocale(selected);
      } else {
        setAutomatic(true);
        await applyLocale(await detectAutomaticLocale());
      }
      if (!cancelled) setReady(true);
    })();
    return () => { cancelled = true; };
  }, [applyLocale, detectAutomaticLocale]);

  useEffect(() => {
    observerRef.current?.disconnect();
    const observer = new MutationObserver((mutations) => {
      if (translatingRef.current || locale === "fr") return;
      const roots: Node[] = [];
      for (const mutation of mutations) {
        mutation.addedNodes.forEach((node) => roots.push(node));
        if (mutation.type === "characterData" && mutation.target) roots.push(mutation.target);
      }
      if (!roots.length) return;
      translatingRef.current = true;
      void Promise.all(roots.map((root) => translateSubtree(root, locale))).finally(() => {
        translatingRef.current = false;
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    observerRef.current = observer;
    return () => observer.disconnect();
  }, [locale]);

  const value = useMemo(() => ({ locale, automatic, ready, setLanguage }), [locale, automatic, ready, setLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useKeloIdLanguage() {
  return useContext(LanguageContext);
}
