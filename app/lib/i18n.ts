import { parseWithZod } from "@conform-to/zod";
import { useFetchers } from "react-router";
import { useRequestInfo } from "~/lib/request-info";
import { LocaleFormSchema } from "~/lib/validations";
import {
  createTranslator,
  DEFAULT_LOCALE,
  type Locale,
  type MessageScope,
} from "~/locales";

function useOptimisticLocale(): Locale | undefined {
  const fetchers = useFetchers();
  const localeFetcher = fetchers.find(
    (f) => f.formAction === "/resources/locale-switch"
  );

  if (localeFetcher?.formData) {
    const submission = parseWithZod(localeFetcher.formData, {
      schema: LocaleFormSchema,
    });

    if (submission.status === "success") {
      return submission.value.locale;
    }
  }
}

/**
 * Current UI locale from the root loader (cookie / Accept-Language),
 * including an in-flight locale switch when present.
 */
export function useLocale(): Locale {
  const requestInfo = useRequestInfo();
  const optimisticLocale = useOptimisticLocale();
  return optimisticLocale ?? requestInfo.userPrefs.locale ?? DEFAULT_LOCALE;
}

/**
 * Bound `t(key)` helper for the active locale.
 * Pass a scope (`marketing` | `saas`) to merge that surface with shared chrome.
 */
export function useTranslation(scope: MessageScope = "shared") {
  const locale = useLocale();
  const t = createTranslator(locale, scope);
  return { t, locale };
}
