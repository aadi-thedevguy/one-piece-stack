import { parseWithZod } from "@conform-to/zod";
import { useFetchers } from "react-router";
import { useRequestInfo } from "~/lib/request-info";
import { LocaleFormSchema } from "~/lib/validations";
import { createTranslator, DEFAULT_LOCALE, type Locale } from "~/locales";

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
 */
export function useTranslation() {
  const locale = useLocale();
  const t = createTranslator(locale);
  return { t, locale };
}
