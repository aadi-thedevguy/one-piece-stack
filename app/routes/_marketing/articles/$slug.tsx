import { data, useLoaderData } from "react-router";
import { ArticlePage } from "~/components/content/article-page";
import { getArticle, requireArticle } from "~/lib/content/articles";
import { getDomainUrl } from "~/lib/utils";
import type { Route } from "./+types/$slug";

/** Reserved slugs that already have dedicated marketing routes. */
const RESERVED_SLUGS = new Set(["privacy", "tos", "cookie"]);

export const loader = ({ params, request }: Route.LoaderArgs) => {
  const slug = params.slug;
  if (!slug || RESERVED_SLUGS.has(slug)) {
    throw new Response("Not Found", { status: 404 });
  }

  const article = requireArticle(slug);
  return data({
    title: article.title,
    description: article.description,
    html: article.html,
    markdown: article.markdown,
    pageUrl: `${getDomainUrl(request)}/articles/${article.slug}`,
  });
};

export default function ArticleSlugPage() {
  const { title, description, html, markdown, pageUrl } =
    useLoaderData<typeof loader>();

  return (
    <ArticlePage
      description={description}
      html={html}
      markdown={markdown}
      pageUrl={pageUrl}
      title={title}
    />
  );
}

export function meta({ params }: Route.MetaArgs) {
  const slug = params.slug;
  if (!slug || RESERVED_SLUGS.has(slug)) {
    return [{ title: "Not Found" }];
  }
  const article = getArticle(slug);
  return [
    { title: article?.title ?? "Article" },
    article?.description
      ? { name: "description", content: article.description }
      : undefined,
  ].filter(Boolean);
}
