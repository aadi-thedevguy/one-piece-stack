import { Link } from "react-router";
import { CopyPageMenu } from "~/components/content/copy-page-menu";
import { Button } from "~/components/ui/button";

interface ArticlePageProps {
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
  showBackLink = true,
}: ArticlePageProps) {
  return (
    <main className="flex-1 grow">
      <div className="mx-auto flex max-w-[75ch] flex-wrap items-center justify-between gap-3 px-4 pt-6">
        {showBackLink ? (
          <Button asChild className="px-0" variant="link">
            <Link to="/">Go Back</Link>
          </Button>
        ) : (
          <span />
        )}
        <CopyPageMenu markdown={markdown} pageUrl={pageUrl} />
      </div>
      <h1 className="my-6 text-center font-bold text-4xl text-primary tracking-tight sm:text-6xl">
        {title}
      </h1>
      <section
        className="prose prose-sky lg:prose-lg mx-auto my-4 max-w-[75ch] px-4"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: Markdown compiled at build time
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </main>
  );
}
