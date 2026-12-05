import { data, useLoaderData } from "react-router";
import { ArticlePage } from "~/components/content/article-page";
import { requireArticle } from "~/lib/content/articles";
import { getDomainUrl } from "~/lib/utils";
import type { Route } from "./+types/tos";

export const loader = ({ request }: Route.LoaderArgs) => {
  const article = requireArticle("tos");
  return data({
    title: article.title,
    description: article.description,
    html: article.html,
    markdown: article.markdown,
    pageUrl: `${getDomainUrl(request)}/tos`,
  });
};

export default function TermsOfService() {
  const { title, description, html, markdown, pageUrl } =
    useLoaderData<typeof loader>();

  return (
    <ArticlePage
      description={description}
      html={html}
      markdown={markdown}
      pageUrl={pageUrl}
      showBackLink={false}
      title={title}
    />
  );
}
