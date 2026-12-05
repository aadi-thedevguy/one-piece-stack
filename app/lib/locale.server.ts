import * as cookie from "cookie";
import { getClientLocales } from "remix-utils/locales/server";
import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  type Locale,
  SUPPORTED_LOCALES,
} from "~/locales";

const cookieName = "en_locale";

/**
 * Resolve the active UI locale from the preference cookie, falling back to
 * Accept-Language (via remix-utils) and finally English.
 */
export function getLocale(request: Request): Locale {
  const cookieHeader = request.headers.get("cookie");
  const parsed = cookieHeader
    ? cookie.parse(cookieHeader)[cookieName]
    : undefined;

  if (parsed && isSupportedLocale(parsed)) {
    return parsed;
  }

  const clientLocales = getClientLocales(request);
  if (!clientLocales) {
    return DEFAULT_LOCALE;
  }

  for (const clientLocale of clientLocales) {
    const language = clientLocale.split("-").at(0)?.toLowerCase();
    if (language && isSupportedLocale(language)) {
      return language;
    }
    if (isSupportedLocale(clientLocale)) {
      return clientLocale;
    }
  }

  return DEFAULT_LOCALE;
}

export function setLocale(locale: Locale) {
  return cookie.serialize(cookieName, locale, {
    path: "/",
    maxAge: 31_536_000,
    sameSite: "lax",
  });
}

export function getSupportedLocales() {
  return SUPPORTED_LOCALES;
}
