/**
 * Currency helpers based on Accept-Language.
 *
 * UI localization lives under `~/locales` (scoped shared/marketing/saas
 * dictionaries) with cookie persistence in `~/lib/locale.server` and hooks in
 * `~/lib/i18n`.
 */
import { getClientLocales } from "remix-utils/locales/server";
import { CURRENCIES } from "~/constants/index";

export function getDefaultCurrency(request: Request) {
  const locales = getClientLocales(request);

  // Set a default currency if no locales are found.
  if (!locales) return CURRENCIES.USD;
  return locales?.find((locale) => locale === "en-US")
    ? CURRENCIES.USD
    : CURRENCIES.EUR;
}
