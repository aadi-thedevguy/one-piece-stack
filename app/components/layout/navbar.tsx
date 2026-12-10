import { Link } from "react-router";
import { LocaleSwitch } from "~/components/layout/locale-switch";
import { useTranslation } from "~/lib/i18n";
import { Button } from "../ui/button";

export default function Navbar({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();

  return (
    <header className="top-0 z-50 mb-12 flex h-20 w-screen flex-wrap items-center justify-between px-4 py-4 shadow-gray-200 shadow-xs backdrop-blur-sm supports-backdrop-blur:bg-white/60 sm:px-6 lg:px-8 dark:bg-transparent dark:shadow-gray-700">
      <nav className="flex items-center">
        <Link aria-label={t("nav.home")} to="/">
          <Button size="lg" type="button" variant="link">
            {t("nav.home")}
          </Button>
        </Link>
        <Link aria-label={t("nav.pricing")} to="/plans">
          <Button size="lg" type="button" variant="link">
            {t("nav.pricing")}
          </Button>
        </Link>
        <Link aria-label={t("nav.contact")} to="/contact">
          <Button size="lg" type="button" variant="link">
            {t("nav.contact")}
          </Button>
        </Link>
      </nav>
      <div className="flex grow items-center justify-end gap-4">
        <LocaleSwitch />
        {children}
      </div>
    </header>
  );
}
