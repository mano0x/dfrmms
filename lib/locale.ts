/**
 * The languages of the application. Pure.
 *
 * English is the first language and the one the server answers in. The
 * Lithuanian text is an unchecked draft (decision D44): a reader can choose
 * it, and the page then says that it is a draft.
 */
import { en, type Messages } from "./messages/en";
import { lt } from "./messages/lt";

export const LOCALES = ["en", "lt"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

/** Languages whose text nobody has checked yet. A page in one of them shows the note "lang.draft". */
export const DRAFT_LOCALES: readonly Locale[] = ["lt"];

/** The name under which the browser remembers the choice. It holds "en" or "lt" and nothing about the person. */
export const LANGUAGE_KEY = "dfrmms_language";

export const isLocale = (value: unknown): value is Locale => typeof value === "string" && (LOCALES as readonly string[]).includes(value);

/** The stored choice if it is a language we have; otherwise English. */
export const localeFrom = (stored: unknown): Locale => (isLocale(stored) ? stored : DEFAULT_LOCALE);

const TEXTS: Record<Locale, Messages> = { en, lt };

export const messagesFor = (locale: Locale): Messages => TEXTS[locale];

/** How dates are written for each language. */
export const dateLocaleOf = (locale: Locale): string => (locale === "lt" ? "lt-LT" : "en-GB");
