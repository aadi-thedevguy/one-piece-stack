import {
  ChevronDownIcon,
  ClipboardIcon,
  ExternalLinkIcon,
  FileDownIcon,
  FileTextIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { cn } from "~/lib/utils";

interface CopyPageMenuProps {
  className?: string;
  markdown: string;
  pageUrl: string;
}

const ChatGptIcon = ({ className }: { className?: string }) => (
  <svg
    aria-hidden="true"
    className={className}
    fill="currentColor"
    viewBox="0 0 24 24"
  >
    <title>ChatGPT</title>
    <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.908 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.774-4.27 5.99 5.99 0 0 0 3.997-2.908 6.056 6.056 0 0 0-.747-7.001zM13.26 22.53a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.083 3.79-5.844-3.373L14.6 7.145a.075.075 0 0 1 .071 0l4.83 2.787a4.471 4.471 0 0 1-.676 8.055v-5.607a.79.79 0 0 0-.407-.667zm2.01-3.023-.141-.085-4.784-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.166 4.614zM8.257 12.983l-2.02-1.163a.08.08 0 0 1-.038-.057V6.18a4.5 4.5 0 0 1 7.375-3.453l-.146.087L8.666 5.57a.796.796 0 0 0-.393.681zm1.098-2.178L12 9.155l2.645 1.547v3.095L12 15.345l-2.645-1.547z" />
  </svg>
);

const ClaudeIcon = ({ className }: { className?: string }) => (
  <svg
    aria-hidden="true"
    className={className}
    fill="currentColor"
    viewBox="0 0 24 24"
  >
    <title>Claude</title>
    <path d="M4.714 14.5 12 3l7.286 11.5H4.714ZM12 21l-3.5-5.5h7L12 21Z" />
  </svg>
);

const askAboutPagePrompt = (pageUrl: string) =>
  `Read from ${pageUrl} so I can ask questions about it.`;

const chatgptUrl = (pageUrl: string) =>
  `https://chatgpt.com/?hints=search&q=${encodeURIComponent(askAboutPagePrompt(pageUrl))}`;

const claudeUrl = (pageUrl: string) =>
  `https://claude.ai/new?q=${encodeURIComponent(askAboutPagePrompt(pageUrl))}`;

interface MenuRowProps {
  external?: boolean;
  icon: ReactNode;
  subtitle: string;
  title: string;
}

const MenuRow = ({ icon, title, subtitle, external = false }: MenuRowProps) => (
  <span className="flex min-w-0 items-start gap-3">
    <span className="mt-0.5 text-muted-foreground [&_svg]:size-4">{icon}</span>
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-1.5 font-medium text-foreground text-sm">
        {title}
        {external ? (
          <ExternalLinkIcon
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        ) : null}
      </span>
      <span className="block text-muted-foreground text-xs leading-snug">
        {subtitle}
      </span>
    </span>
  </span>
);

export function CopyPageMenu({
  markdown,
  pageUrl,
  className,
}: CopyPageMenuProps) {
  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      toast.success("Copied page as Markdown");
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          className={cn(
            "group gap-2 data-[state=open]:bg-accent data-[state=open]:text-accent-foreground",
            className
          )}
          type="button"
          variant="outline"
        >
          <ClipboardIcon aria-hidden="true" className="size-4" />
          Copy page
          <ChevronDownIcon
            aria-hidden="true"
            className="size-4 opacity-70 transition-transform group-data-[state=open]:rotate-180"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80 p-1.5" sideOffset={8}>
        <DropdownMenuItem
          className="cursor-pointer items-start py-2.5"
          onSelect={() => {
            copyMarkdown().catch(() => undefined);
          }}
        >
          <MenuRow
            icon={<ClipboardIcon />}
            subtitle="Copy page as Markdown for LLMs"
            title="Copy page"
          />
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer items-start py-2.5">
          <a href="/llms.txt" rel="noopener noreferrer" target="_blank">
            <MenuRow
              external
              icon={<FileTextIcon />}
              subtitle="Index of docs as Markdown for LLMs"
              title="llms.txt"
            />
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer items-start py-2.5">
          <a href="/llms-full.txt" rel="noopener noreferrer" target="_blank">
            <MenuRow
              external
              icon={<FileDownIcon />}
              subtitle="View all docs as Markdown for LLMs"
              title="llms-full.txt"
            />
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer items-start py-2.5">
          <a
            href={chatgptUrl(pageUrl)}
            rel="noopener noreferrer"
            target="_blank"
          >
            <MenuRow
              external
              icon={<ChatGptIcon />}
              subtitle="Ask questions about this page"
              title="Open in ChatGPT"
            />
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer items-start py-2.5">
          <a
            href={claudeUrl(pageUrl)}
            rel="noopener noreferrer"
            target="_blank"
          >
            <MenuRow
              external
              icon={<ClaudeIcon />}
              subtitle="Ask questions about this page"
              title="Open in Claude"
            />
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
