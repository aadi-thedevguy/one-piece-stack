import { getFormProps, useForm } from "@conform-to/react";
import { parseWithZod } from "@conform-to/zod";
import { LanguagesIcon } from "lucide-react";
import { useRef } from "react";
import { useFetcher, useFetchers } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { ServerOnly } from "remix-utils/server-only";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { useTranslation } from "~/lib/i18n";
import { useRequestInfo } from "~/lib/request-info";
import { LocaleFormSchema } from "~/lib/validations";
import {
  DEFAULT_LOCALE,
  type Locale,
  localeLabels,
  SUPPORTED_LOCALES,
} from "~/locales";

/**
 * If the user is changing their locale preference, return the optimistic value.
 */
export function useOptimisticLocale() {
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

export function LocaleSwitch({
  align = "start",
  userPreference,
}: {
  align?: "start" | "center" | "end";
  userPreference?: Locale | null;
}) {
  const fetcher = useFetcher();
  const formRef = useRef<HTMLFormElement>(null);
  const requestInfo = useRequestInfo();
  const { t } = useTranslation();

  const [form] = useForm({
    id: "locale-switch",
    lastResult: undefined,
  });

  const optimisticLocale = useOptimisticLocale();
  const locale =
    optimisticLocale ??
    userPreference ??
    requestInfo.userPrefs.locale ??
    DEFAULT_LOCALE;

  return (
    <fetcher.Form
      method="POST"
      ref={formRef}
      {...getFormProps(form)}
      action="/resources/locale-switch"
    >
      <AuthenticityTokenInput />
      <HoneypotInputs />
      <ServerOnly>
        {() => (
          <input name="redirectTo" type="hidden" value={requestInfo.path} />
        )}
      </ServerOnly>
      <input name="locale" type="hidden" value={locale} />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            aria-label={t("nav.language")}
            className="w-20 justify-between gap-2 sm:w-36"
            size="sm"
            type="button"
            variant="outline"
          >
            <span className="flex min-w-0 items-center gap-2">
              <LanguagesIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span
                aria-hidden="true"
                className="shrink-0 font-semibold uppercase"
              >
                {locale}
              </span>
            </span>
            <span className="hidden truncate sm:inline">
              {localeLabels[locale as keyof typeof localeLabels]}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align={align} className="min-w-44">
          <DropdownMenuLabel>{t("nav.language")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            onValueChange={(nextLocale) => {
              const formData = formRef.current
                ? new FormData(formRef.current)
                : new FormData();
              formData.set("locale", nextLocale);
              formData.set("redirectTo", requestInfo.path);
              fetcher.submit(formData, {
                method: "POST",
                action: "/resources/locale-switch",
              });
            }}
            value={locale}
          >
            {SUPPORTED_LOCALES.map((supportedLocale) => (
              <DropdownMenuRadioItem
                key={supportedLocale}
                value={supportedLocale}
              >
                <span className="mr-2 font-semibold uppercase">
                  {supportedLocale}
                </span>
                {localeLabels[supportedLocale]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </fetcher.Form>
  );
}
