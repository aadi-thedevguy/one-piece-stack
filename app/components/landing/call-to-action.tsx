import { GitHubLogoIcon } from "@radix-ui/react-icons";
import { useTranslation } from "~/lib/i18n";
import { buttonVariants } from "../ui/button";

export default function CTA() {
  const { t } = useTranslation("marketing");

  return (
    <article className="mx-auto my-32 max-w-7xl rounded-xl bg-accent px-6 py-20 text-center text-accent-foreground sm:px-12 lg:px-24">
      <div className="flex flex-col items-center">
        <h2 className="font-bold text-3xl text-secondary-foreground sm:text-4xl">
          {t("marketing.cta.subject")}
        </h2>
        <p className="mt-6 max-w-2xl text-lg text-secondary-foreground leading-8">
          {t("marketing.cta.subtitle")}
        </p>
        <div className="mt-10">
          <a
            className={buttonVariants({
              variant: "default",
              size: "lg",
            })}
            href="https://github.com/aadi-thedevguy/one-piece-stack"
            rel="noreferrer noopener"
            target="_blank"
          >
            {t("marketing.cta.button")}
            <GitHubLogoIcon aria-hidden="true" className="ml-3 h-5 w-5" />
          </a>
        </div>
      </div>
    </article>
  );
}
