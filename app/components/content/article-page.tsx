import { Link } from "react-router";
import { CopyPageMenu } from "~/components/content/copy-page-menu";
import { Button } from "~/components/ui/button";
import { formatArticleMarkdownForLlms } from "~/lib/content/articles";

interface ArticlePageProps {
  description?: string;
  html: string;
  markdown: string;
  pageUrl: string;
  showBackLink?: boolean;
  title: string;
}

export function ArticlePage({
  title,
  html,
  markdown,
  pageUrl,
  description,
  showBackLink = true,
}: ArticlePageProps) {
  const markdownForLlms = formatArticleMarkdownForLlms({
    title,
    description,
    markdown,
  });

  return (
    <main className="flex-1 grow px-4 pb-16">
      <div className="mx-auto max-w-[72ch] pt-8 sm:pt-10">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-border/60 border-b pb-6">
          {showBackLink ? (
            <Button
              asChild
              className="h-auto px-0 text-muted-foreground"
              variant="link"
            >
              <Link to="/">← Back</Link>
            </Button>
          ) : (
            <span className="text-muted-foreground text-sm">Legal</span>
          )}
          <CopyPageMenu markdown={markdownForLlms} pageUrl={pageUrl} />
        </div>

        <header className="mb-10 space-y-3">
          <h1 className="text-balance font-semibold text-3xl text-foreground tracking-tight sm:text-4xl">
            {title}
          </h1>
          {description ? (
            <p className="max-w-prose text-base text-muted-foreground leading-relaxed sm:text-lg">
              {description}
            </p>
          ) : null}
        </header>

        <section
          className="prose prose-neutral dark:prose-invert lg:prose-lg max-w-none prose-headings:scroll-mt-24 prose-headings:font-semibold prose-a:text-primary prose-headings:tracking-tight prose-a:underline-offset-4"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Markdown compiled at build time
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </main>
  );
}
