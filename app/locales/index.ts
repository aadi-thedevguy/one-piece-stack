import { marketingDe } from "./marketing/de";
import { marketingEn } from "./marketing/en";
import { marketingEs } from "./marketing/es";
import { marketingFr } from "./marketing/fr";
import { saasDe } from "./saas/de";
import { saasEn } from "./saas/en";
import { saasEs } from "./saas/es";
import { saasFr } from "./saas/fr";
import { sharedDe } from "./shared/de";
import { sharedEn } from "./shared/en";
import { sharedEs } from "./shared/es";
import { sharedFr } from "./shared/fr";

export const SUPPORTED_LOCALES = ["en", "de", "es", "fr"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const MESSAGE_SCOPES = ["shared", "marketing", "saas"] as const;

export type MessageScope = (typeof MESSAGE_SCOPES)[number];

export type SharedMessages = Record<keyof typeof sharedEn, string>;
export type MarketingMessages = Record<keyof typeof marketingEn, string>;
export type SaasMessages = Record<keyof typeof saasEn, string>;

export type MessageKey = keyof typeof sharedEn;
export type MarketingMessageKey = keyof typeof marketingEn;
export type SaasMessageKey = keyof typeof saasEn;

export const DEFAULT_LOCALE: Locale = "en";

export const localeLabels: Record<Locale, string> = {
  en: "English",
  de: "Deutsch",
  es: "Español",
  fr: "Français",
};

const sharedCatalog = {
  en: sharedEn,
  de: sharedDe,
  es: sharedEs,
  fr: sharedFr,
} as const satisfies Record<Locale, SharedMessages>;

const marketingCatalog = {
  en: marketingEn,
  de: marketingDe,
  es: marketingEs,
  fr: marketingFr,
} as const satisfies Record<Locale, MarketingMessages>;

const saasCatalog = {
  en: saasEn,
  de: saasDe,
  es: saasEs,
  fr: saasFr,
} as const satisfies Record<Locale, SaasMessages>;

const catalogs = {
  shared: sharedCatalog,
  marketing: marketingCatalog,
  saas: saasCatalog,
} as const;

export function isSupportedLocale(value: string): value is Locale {
  return SUPPORTED_LOCALES.includes(value as Locale);
}

/**
 * Load messages for a surface scope. Shared chrome strings are always merged
 * in. Missing keys fall back to the default locale (English).
 *
 * Inspired by supastarter's getMessagesForLocale(locale, scope) pattern —
 * expand marketing/saas dictionaries without translating everything at once.
 */
export function getMessagesForLocale(
  locale: Locale,
  scope: MessageScope = "shared"
): Record<string, string> {
  const resolvedLocale = isSupportedLocale(locale) ? locale : DEFAULT_LOCALE;

  const defaultShared = sharedCatalog[DEFAULT_LOCALE];
  const localeShared = sharedCatalog[resolvedLocale] ?? defaultShared;

  if (scope === "shared") {
    return { ...defaultShared, ...localeShared };
  }

  const scopedCatalog = catalogs[scope];
  const defaultScoped = scopedCatalog[DEFAULT_LOCALE];
  const localeScoped = scopedCatalog[resolvedLocale] ?? defaultScoped;

  return {
    ...defaultShared,
    ...defaultScoped,
    ...localeShared,
    ...localeScoped,
  };
}

export function translate(
  locale: Locale,
  key: string,
  params?: Record<string, string | number>,
  scope: MessageScope = "shared"
): string {
  const messages = getMessagesForLocale(locale, scope);
  const fallback = getMessagesForLocale(DEFAULT_LOCALE, scope);
  let message = messages[key] ?? fallback[key] ?? key;

  if (params) {
    for (const [name, value] of Object.entries(params)) {
      message = message.replaceAll(`{{${name}}}`, String(value));
    }
  }

  return message;
}

export function createTranslator(
  locale: Locale,
  scope: MessageScope = "shared"
) {
  return (key: string, params?: Record<string, string | number>) =>
    translate(locale, key, params, scope);
}
