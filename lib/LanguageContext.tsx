"use client";
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { en, message, type MessageKey, type Messages } from "./messages/en";
import { DEFAULT_LOCALE, DRAFT_LOCALES, LANGUAGE_KEY, localeFrom, messagesFor, type Locale } from "./locale";

/**
 * The language the reader chose, and the words in it.
 *
 * The choice is kept in the browser only ("en" or "lt"); the server does not
 * know it and does not need to. The first paint is always English, the same
 * on the server and in the browser, and the stored choice is applied right
 * after: that keeps the page free of scripts in the HTML.
 */
type Words = {
  locale: Locale;
  messages: Messages;
  /** True when the chosen language is a draft nobody has checked. */
  draft: boolean;
  setLocale: (locale: Locale) => void;
  /** The text for a key in the chosen language, with its placeholders filled in. */
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
};

const LanguageContext = createContext<Words>({
  locale: DEFAULT_LOCALE,
  messages: en,
  draft: false,
  setLocale: () => {},
  t: (key, values) => message(key, values, en),
});

/* A small store around localStorage, so every part of the page changes together. */
const listeners = new Set<() => void>();
/** The choice made in this visit; used when the browser refuses to store anything. */
let chosen: Locale | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readChoice(): Locale {
  if (chosen) return chosen;
  try {
    return localeFrom(window.localStorage.getItem(LANGUAGE_KEY));
  } catch {
    return DEFAULT_LOCALE;
  }
}

function writeChoice(locale: Locale) {
  chosen = locale;
  try {
    window.localStorage.setItem(LANGUAGE_KEY, locale);
  } catch {
    // Private windows may refuse; the choice then lasts for this visit.
  }
  listeners.forEach((listener) => listener());
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const locale = useSyncExternalStore(subscribe, readChoice, () => DEFAULT_LOCALE);

  // Screen readers and the browser's own translation offer need to know the language of the page.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<Words>(() => {
    const messages = messagesFor(locale);
    return { locale, messages, draft: DRAFT_LOCALES.includes(locale), setLocale: writeChoice, t: (key, values) => message(key, values, messages) };
  }, [locale]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useWords = () => useContext(LanguageContext);
