/** biome-ignore-all lint/correctness/noUndeclaredVariables: Route component uses undeclared globals via context */
/** biome-ignore-all lint/security/noDangerouslySetInnerHtml: Scripts inject HTML intentionally */

import { OpenImgContextProvider } from "openimg/react";
import type React from "react";
import {
  data,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
} from "react-router";
import { AuthenticityTokenProvider } from "remix-utils/csrf/react";
import { HoneypotProvider } from "remix-utils/honeypot/react";
import { GeneralErrorBoundary } from "~/components/layout/error-boundary";
import Footer from "~/components/layout/footer";
import { LocaleSwitch } from "~/components/layout/locale-switch";
import Navbar from "~/components/layout/navbar";
import { EpicProgress } from "~/components/layout/progress-bar";
import { EpicToaster } from "~/components/layout/sonner";
import { useToast } from "~/components/layout/toaster";
import { UserDropdown } from "~/components/layout/user-dropdown";
import { buttonVariants } from "~/components/ui/button";
import { getUserId, logout } from "~/lib/auth/auth.server";
import { PlausibleScript } from "~/lib/client/analytics";
import { ClientHintCheck, getHints } from "~/lib/client/client-hints";
import { useNonce } from "~/lib/client/nonce-provider";
import { csrf } from "~/lib/csrf.server";
import { getEnv } from "~/lib/env.server";
import { honeypot } from "~/lib/honeypot.server";
import { useTranslation } from "~/lib/i18n";
import { getLocale } from "~/lib/locale.server";
import { getTheme, type Theme } from "~/lib/theme.server";
import { getToast } from "~/lib/toast.server";
import { combineHeaders, getDomainUrl, getImgSrc } from "~/lib/utils";
import type { Route } from "./+types/root";
import tailwindStyleSheetUrl from "./app.css?url";
import { prisma } from "./lib/db.server";
import { pipeHeaders } from "./lib/headers.server";
import { makeTimings, time } from "./lib/timing.server";
import { ThemeSwitch, useTheme } from "./routes/resources/theme-switch";

export const links: Route.LinksFunction = () =>
  [
    {
      rel: "icon",
      href: "/avatar1.png",
      sizes: "48x48",
    },
    { rel: "stylesheet", href: tailwindStyleSheetUrl },
  ].filter(Boolean);

export const meta: Route.MetaFunction = () => [
  { title: "One Piece Stack" },
  { name: "description", content: "" },
  {
    property: "og:site",
    content: "",
  },
  {
    property: "og:url",
    content: "",
  },
  {
    property: "og:title",
    content: "",
  },
  {
    property: "og:description",
    content: "",
  },
  {
    property: "og:image",
    content: "",
  },
  {
    name: "twitter:card",
    content: "summary_large_image",
  },
  {
    name: "twitter:site",
    content: "",
  },
  {
    name: "twitter:url",
    content: "",
  },
  {
    name: "twitter:title",
    content: "One Piece Stack",
  },
  {
    name: "twitter:description",
    content: "",
  },
  {
    name: "twitter:image",
    content: "",
  },
];

export async function loader({ request }: Route.LoaderArgs) {
  const timings = makeTimings("root loader");
  const userId = await time(() => getUserId(request), {
    timings,
    type: "getUserId",
    desc: "getUserId in root",
  });

  const user = userId
    ? await time(
        () =>
          prisma.user.findUnique({
            select: {
              id: true,
              name: true,
              username: true,
              image: { select: { objectKey: true } },
              roles: {
                where: { scope: "platform" },
                select: {
                  name: true,
                  permissions: {
                    select: { entity: true, action: true, access: true },
                  },
                },
              },
            },
            where: { id: userId },
          }),
        { timings, type: "find user", desc: "find user in root" }
      )
    : null;
  if (userId && !user) {
    console.info("something weird happened");
    // something weird happened... The user is authenticated but we can't find
    // them in the database. Maybe they were deleted? Let's log them out.
    await logout({ request, redirectTo: "/" });
  }
  const { toast, headers: toastHeaders } = await getToast(request);
  const honeyProps = await honeypot.getInputProps();
  const [csrfToken, csrfCookieHeader] = await csrf.commitToken();

  return data(
    {
      user,
      requestInfo: {
        hints: getHints(request),
        origin: getDomainUrl(request),
        path: new URL(request.url).pathname,
        userPrefs: {
          theme: getTheme(request),
          locale: getLocale(request),
        },
      },
      ENV: getEnv(),
      toast,
      honeyProps,
      csrfToken,
    },
    {
      headers: combineHeaders(
        toastHeaders,
        csrfCookieHeader ? { "set-cookie": csrfCookieHeader } : null
      ),
    }
  );
}

export const headers = pipeHeaders;

function Document({
  children,
  nonce,
  theme = "light",
  lang = "en",
  env = {},
}: {
  children: React.ReactNode;
  nonce: string;
  theme?: Theme;
  lang?: string;
  env?: Record<string, string | undefined>;
  allowIndexing?: boolean;
}) {
  // Gate on the same `env` object serialized to window.ENV so SSR/client match
  // when the root loader fails and Layout passes an empty env.
  const allowIndexing = env.ALLOW_INDEXING !== "false";
  const plausibleScriptUrl = env.PLAUSIBLE_SCRIPT_URL;
  const serverUrl = env.SERVER_URL ?? "";

  return (
    <html className={`${theme}`} lang={lang}>
      <head>
        <ClientHintCheck nonce={nonce} />
        <Meta />
        <meta charSet="utf-8" />
        <meta content="width=device-width,initial-scale=1" name="viewport" />
        {allowIndexing ? null : (
          <meta content="noindex, nofollow" name="robots" />
        )}
        <Links />
      </head>
      <body className="h-full max-w-screen overflow-x-hidden bg-background font-sans text-foreground">
        {children}
        <script
          dangerouslySetInnerHTML={{
            __html: `window.ENV = ${JSON.stringify(env)}`,
          }}
          nonce={nonce}
        />
        <ScrollRestoration nonce={nonce} />
        <Scripts nonce={nonce} />
        {plausibleScriptUrl ? (
          <PlausibleScript
            domain={serverUrl}
            nonce={nonce}
            src={plausibleScriptUrl}
          />
        ) : null}
      </body>
    </html>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  // if there was an error running the loader, data could be missing
  const layoutData = useLoaderData<typeof loader | null>();
  const nonce = useNonce();
  const theme = useTheme();
  const locale = layoutData?.requestInfo.userPrefs.locale ?? "en";
  return (
    <Document env={layoutData?.ENV} lang={locale} nonce={nonce} theme={theme}>
      {children}
    </Document>
  );
}

function App() {
  const loaderData = useLoaderData<typeof loader>();
  const theme = useTheme();
  const { t } = useTranslation();
  const loginLabel = t("nav.login");
  useToast(loaderData.toast);

  return (
    <OpenImgContextProvider
      getSrc={getImgSrc}
      optimizerEndpoint="/resources/images"
    >
      <div className="flex h-screen flex-col justify-between">
        <Navbar>
          <div className="flex items-center gap-3 sm:gap-4">
            {loaderData.user ? (
              <UserDropdown />
            ) : (
              <Link
                className={buttonVariants({ size: "lg", variant: "default" })}
                to="/login"
              >
                {loginLabel}
              </Link>
            )}
          </div>
        </Navbar>

        <div className="flex-1">
          <Outlet />
        </div>

        <Footer>
          <ThemeSwitch
            userPreference={loaderData.requestInfo.userPrefs.theme}
          />
          <LocaleSwitch
            align="start"
            userPreference={loaderData.requestInfo.userPrefs.locale}
          />
        </Footer>
      </div>
      <EpicToaster closeButton position="top-center" theme={theme ?? "light"} />
      <EpicProgress />
    </OpenImgContextProvider>
  );
}

function AppWithProviders() {
  const providerData = useLoaderData<typeof loader>();
  return (
    <AuthenticityTokenProvider token={providerData.csrfToken}>
      <HoneypotProvider {...providerData.honeyProps}>
        <App />
      </HoneypotProvider>
    </AuthenticityTokenProvider>
  );
}
export default AppWithProviders;

// this is a last resort error boundary. There's not much useful information we
// can offer at this level.
export const ErrorBoundary = GeneralErrorBoundary;
