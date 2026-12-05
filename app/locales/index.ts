import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";

export const SUPPORTED_LOCALES = ["en", "es", "fr"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export type Messages = Record<keyof typeof en, string>;

export type MessageKey = keyof typeof en;

export const DEFAULT_LOCALE: Locale = "en";

export const localeMessages = {
  en,
  es,
  fr,
} as const satisfies Record<Locale, Messages>;

export const localeLabels: Record<Locale, string> = {
  en: "English",
  es: "Español",
  fr: "Français",
};

export function isSupportedLocale(value: string): value is Locale {
  return SUPPORTED_LOCALES.includes(value as Locale);
}

export function getMessages(locale: Locale): Messages {
  return localeMessages[locale] ?? localeMessages[DEFAULT_LOCALE];
}

/**
 * Look up a message by key. Falls back to English, then the key itself.
 */
export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Record<string, string | number>
): string {
  const messages = getMessages(locale);
  const fallback = localeMessages[DEFAULT_LOCALE];
  let message = messages[key] ?? fallback[key] ?? key;

  if (params) {
    for (const [name, value] of Object.entries(params)) {
      message = message.replaceAll(`{{${name}}}`, String(value));
    }
  }

  return message;
}

export function createTranslator(locale: Locale) {
  return (key: MessageKey, params?: Record<string, string | number>) =>
    translate(locale, key, params);
}
