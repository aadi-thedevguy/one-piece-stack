import { parse } from "marked";

/**
 * Build-time article corpus.
 * Drop a `.md` / `.mdx` file in `content/articles/` — slug = filename without extension.
 */
const articleModules = import.meta.glob(
  "../../../content/articles/**/*.{md,mdx}",
  {
    query: "?raw",
    import: "default",
    eager: true,
  }
) as Record<string, string>;

export interface Article {
  description?: string;
  html: string;
  markdown: string;
  slug: string;
  title: string;
}

interface Frontmatter {
  description?: string;
  title?: string;
}

const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const MARKDOWN_EXTENSION_PATTERN = /\.(md|mdx)$/i;
const WRAPPED_QUOTE_PATTERN = /^["']|["']$/g;

const parseFrontmatter = (raw: string): { data: Frontmatter; body: string } => {
  const match = FRONTMATTER_PATTERN.exec(raw.trimStart());
  if (!match) {
    return { data: {}, body: raw };
  }

  const [, frontmatterBlock = "", body = ""] = match;
  const data: Frontmatter = {};

  for (const line of frontmatterBlock.split("\n")) {
    const separatorIndex = line.indexOf(":");
    if (separatorIndex === -1) {
      continue;
    }
    const key = line.slice(0, separatorIndex).trim();
    const value = line
      .slice(separatorIndex + 1)
      .trim()
      .replace(WRAPPED_QUOTE_PATTERN, "");
    if (key === "title" || key === "description") {
      data[key] = value;
    }
  }

  return { data, body: body.trimStart() };
};

const slugFromPath = (modulePath: string): string => {
  const fileName = modulePath.split("/").at(-1) ?? modulePath;
  return fileName.replace(MARKDOWN_EXTENSION_PATTERN, "");
};

const titleFromSlug = (slug: string): string =>
  slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

const buildArticle = (modulePath: string, raw: string): Article => {
  const slug = slugFromPath(modulePath);
  const { data, body } = parseFrontmatter(raw);
  const markdown = body.trim();
  const html = parse(markdown, { async: false }) as string;

  return {
    slug,
    title: data.title ?? titleFromSlug(slug),
    description: data.description,
    markdown,
    html,
  };
};

const articlesBySlug = new Map<string, Article>();

for (const [modulePath, raw] of Object.entries(articleModules)) {
  const article = buildArticle(modulePath, raw);
  articlesBySlug.set(article.slug, article);
}

export const getArticle = (slug: string): Article | undefined =>
  articlesBySlug.get(slug);

export const getAllArticles = (): Article[] =>
  [...articlesBySlug.values()].sort((a, b) => a.slug.localeCompare(b.slug));

export const requireArticle = (slug: string): Article => {
  const article = getArticle(slug);
  if (!article) {
    throw new Response(`Article not found: ${slug}`, { status: 404 });
  }
  return article;
};

/** Slugs with dedicated top-level marketing routes (not under `/articles/:slug`). */
const TOP_LEVEL_ARTICLE_SLUGS = new Set(["privacy", "tos", "cookie"]);

export const getArticlePath = (slug: string): string =>
  TOP_LEVEL_ARTICLE_SLUGS.has(slug) ? `/${slug}` : `/articles/${slug}`;

/** Index of articles for LLM tooling (`/llms.txt`). */
export const getLlmsTxt = (siteUrl?: string): string => {
  const articles = getAllArticles();
  const lines = [
    "# One Piece Stack",
    "",
    "> Legal and product content as Markdown for LLMs.",
    "",
    siteUrl
      ? `- [Full corpus](${siteUrl}/llms-full.txt): all articles in one file`
      : "- [Full corpus](/llms-full.txt): all articles in one file",
    "",
    "## Articles",
    "",
  ];

  for (const article of articles) {
    const path = getArticlePath(article.slug);
    const href = siteUrl ? `${siteUrl}${path}` : path;
    const blurb = article.description ? `: ${article.description}` : "";
    lines.push(`- [${article.title}](${href})${blurb}`);
  }

  lines.push("");
  return `${lines.join("\n")}\n`;
};

/**
 * Markdown shape for a single article when copying for LLMs.
 * Matches the per-article section used by `getLlmsFullText` (title heading + body).
 */
export const formatArticleMarkdownForLlms = (
  article: Pick<Article, "description" | "markdown" | "title">
): string =>
  [
    `# ${article.title}`,
    article.description ? `Description: ${article.description}` : undefined,
    "",
    article.markdown.trim(),
    "",
  ]
    .filter((line): line is string => line !== undefined)
    .join("\n");

/** Concatenated markdown corpus for LLM tooling (`/llms-full.txt`). */
export const getLlmsFullText = (siteUrl?: string): string => {
  const articles = getAllArticles();
  const header = [
    "# One Piece Stack — Full documentation (Markdown)",
    "",
    "This file concatenates all articles from `content/articles/` for LLM context.",
    siteUrl ? `Site: ${siteUrl}` : undefined,
    "",
  ]
    .filter((line): line is string => line !== undefined)
    .join("\n");

  const body = articles
    .map((article) => {
      const path = getArticlePath(article.slug);
      const source = siteUrl ? `${siteUrl}${path}` : path;
      return [
        "---",
        `# ${article.title}`,
        `Source: ${source}`,
        article.description ? `Description: ${article.description}` : undefined,
        "",
        article.markdown,
        "",
      ]
        .filter((line): line is string => line !== undefined)
        .join("\n");
    })
    .join("\n");

  return `${header}\n${body}`.trimEnd() + "\n";
};
