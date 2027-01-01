import { HeartPulse, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { useTranslation } from "~/lib/i18n";
import { cn } from "~/lib/utils";
import { Button, buttonVariants } from "../ui/button";

export default function Navbar({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const closeMenu = () => {
    setMobileMenuOpen(false);
  };

  return (
    <header className="top-0 z-50 mb-12 flex h-20 w-full flex-wrap items-center justify-between px-4 py-4 shadow-gray-200 shadow-xs backdrop-blur-sm supports-backdrop-blur:bg-white/60 sm:px-6 lg:px-8 dark:bg-transparent dark:shadow-gray-700">
      <div className="flex items-center md:hidden">
        <Button
          aria-controls="mobile-navigation-drawer"
          aria-expanded={mobileMenuOpen}
          aria-label="Open navigation menu"
          onClick={() => setMobileMenuOpen(true)}
          ref={triggerRef}
          size="icon"
          type="button"
          variant="ghost"
        >
          <Menu aria-hidden className="size-5" />
        </Button>
      </div>
      {mounted
        ? createPortal(
            <div
              className={cn(
                "fixed inset-0 z-50 transition-[visibility] duration-300 md:hidden",
                mobileMenuOpen
                  ? "pointer-events-auto visible"
                  : "pointer-events-none invisible"
              )}
              id="mobile-navigation-drawer"
            >
              <button
                aria-label="Close navigation menu"
                className={cn(
                  "fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity duration-300",
                  mobileMenuOpen ? "opacity-100" : "opacity-0"
                )}
                onClick={closeMenu}
                type="button"
              />
              <div
                aria-label="Mobile navigation"
                aria-modal="true"
                className={cn(
                  "fixed inset-y-0 left-0 z-10 flex h-full w-72 max-w-[85vw] flex-col gap-6 border-border border-r bg-background p-6 shadow-xl transition-transform duration-300 ease-out",
                  mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
                )}
                role="dialog"
              >
                <div className="flex items-center justify-between border-border border-b pb-4">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-700 text-white">
                    <HeartPulse className="size-5" />
                  </span>
                  <Button
                    aria-label="Close navigation menu"
                    onClick={() => {
                      closeMenu();
                      triggerRef.current?.focus();
                    }}
                    ref={closeButtonRef}
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <X aria-hidden className="size-5" />
                  </Button>
                </div>
                <nav
                  aria-label="Mobile navigation links"
                  className="flex flex-col gap-1"
                >
                  <Link
                    aria-label={t("nav.home")}
                    className="rounded-md px-3 py-2.5 font-medium text-base transition-colors hover:bg-muted"
                    onClick={closeMenu}
                    to="/"
                  >
                    {t("nav.home")}
                  </Link>
                  <Link
                    aria-label={t("nav.pricing")}
                    className="rounded-md px-3 py-2.5 font-medium text-base transition-colors hover:bg-muted"
                    onClick={closeMenu}
                    to="/plans"
                  >
                    {t("nav.pricing")}
                  </Link>
                  <Link
                    aria-label={t("nav.contact")}
                    className="rounded-md px-3 py-2.5 font-medium text-base transition-colors hover:bg-muted"
                    onClick={closeMenu}
                    to="/contact"
                  >
                    {t("nav.contact")}
                  </Link>
                  <Link
                    aria-label={t("nav.book")}
                    className="rounded-md px-3 py-2.5 font-medium text-base transition-colors hover:bg-muted"
                    onClick={closeMenu}
                    to="/book"
                  >
                    {t("nav.book")}
                  </Link>
                  <Link
                    aria-label={t("nav.dashboard")}
                    className="rounded-md px-3 py-2.5 font-medium text-base transition-colors hover:bg-muted"
                    onClick={closeMenu}
                    to="/dashboard"
                  >
                    {t("nav.dashboard")}
                  </Link>
                </nav>
              </div>
            </div>,
            document.body
          )
        : null}
      <nav className="hidden items-center md:flex">
        <Link
          aria-label={t("nav.home")}
          className={buttonVariants({ variant: "link" })}
          to="/"
        >
          {t("nav.home")}
        </Link>
        <Link
          aria-label={t("nav.pricing")}
          className={buttonVariants({ variant: "link" })}
          to="/plans"
        >
          {t("nav.pricing")} 
        </Link>
        <Link
          aria-label={t("nav.contact")}
          className={buttonVariants({ variant: "link" })}
          to="/contact"
        >
          {t("nav.contact")}
        </Link>
        <Link
          aria-label={t("nav.book")}
          className={buttonVariants({ variant: "link" })}
          to="/book"
        >
          {t("nav.book")}
        </Link>
        <Link
          aria-label={t("nav.dashboard")}
          className={buttonVariants({ variant: "link" })}
          to="/dashboard"
        >
          {t("nav.dashboard")}
        </Link>
      </nav>
      <div className="flex grow items-center justify-end gap-4">{children}</div>
    </header>
  );
}
