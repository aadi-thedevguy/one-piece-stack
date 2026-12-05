import { getLlmsFullText } from "~/lib/content/articles";
import { getDomainUrl } from "~/lib/utils";
import type { Route } from "./+types/llms-full[.]txt";

export function loader({ request }: Route.LoaderArgs) {
  const body = getLlmsFullText(getDomainUrl(request));
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": `public, max-age=${60 * 5}`,
    },
  });
}
