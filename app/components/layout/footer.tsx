import { GitHubLogoIcon, TwitterLogoIcon } from "@radix-ui/react-icons";
import { Link } from "react-router";
import { useTranslation } from "~/lib/i18n";
import { cn } from "~/lib/utils";
import { buttonVariants } from "../ui/button";

const FOOTER_SOCIALS = [
  {
    ariaLabel: "Github Repository",
    icon: <GitHubLogoIcon className="h-6 w-6" />,
    href: "https://github.com/aadi-thedevguy/one-piece-stack",
  },
  {
    ariaLabel: "Twitter Profile",
    icon: <TwitterLogoIcon className="h-6 w-6" />,
    href: "https://twitter.com/Aadi__khare",
  },
] as const;

function Footer({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();

  const links = [
    { label: t("footer.home"), href: "/" },
    { label: t("footer.pricing"), href: "/plans" },
    { label: t("footer.profile"), href: "/my-profile" },
  ];
  const legal = [
    { label: t("footer.tos"), href: "/tos" },
    { label: t("footer.privacy"), href: "/privacy" },
  ];

  return (
    <footer className="mt-24 border-border border-t bg-secondary">
      <div className="mx-auto flex max-w-(--breakpoint-xl) flex-wrap gap-8 px-4 py-20 md:px-8 lg:justify-between lg:gap-0 lg:py-25">
        <div className="w-1/2 lg:w-1/4">
          {children}

          <p className="mt-5 mb-10">
            &copy; {new Date().getFullYear()}{" "}
            <a
              className={cn(buttonVariants({ variant: "link" }), "mx-0 px-0")}
              href="https://aditykhare.com"
              rel="noreferrer noopener"
              target="_blank"
            >
              One Piece Stack.
            </a>{" "}
            {t("footer.rights")}
          </p>

          <p className="mb-1.5 text-card-foreground uppercase tracking-[5px]">
            {t("footer.contact")}
          </p>
          <a
            className={buttonVariants({ variant: "link" })}
            href="mailto:email@aditykhare.com"
          >
            <span className="text-xl">email@aditykhare.com</span>
          </a>
        </div>

        <div className="flex w-full flex-col gap-8 md:flex-row md:justify-between md:gap-0 lg:w-2/3 xl:w-7/12">
          <div>
            <h4 className="mb-9 font-medium text-accent-foreground text-xl">
              {t("footer.quickLinks")}
            </h4>
            <ul>
              {links.map((item) => (
                <li key={item.href}>
                  <Link
                    className={buttonVariants({
                      variant: "link",
                    })}
                    to={item.href}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="mb-9 font-medium text-accent-foreground text-xl">
              {t("footer.legal")}
            </h4>
            <ul>
              {legal.map((item) => (
                <li key={item.href}>
                  <Link
                    className={buttonVariants({
                      variant: "link",
                    })}
                    to={item.href}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="mb-9 font-medium text-accent-foreground text-xl">
              {t("footer.socials")}
            </h4>
            <ul>
              {FOOTER_SOCIALS.map((item) => (
                <li key={item.ariaLabel}>
                  <Link
                    className={buttonVariants({
                      variant: "ghost",
                      size: "icon",
                    })}
                    title={item.ariaLabel}
                    to={item.href}
                  >
                    {item.icon}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
