import CTA from "~/components/landing/call-to-action";
import DemoSteps from "~/components/landing/demo-steps";
import FAQ from "~/components/landing/faq";
import Features from "~/components/landing/features";
import Hero from "~/components/landing/hero";
import Testimonials from "~/components/landing/testimonial";
import { SpiralArrowIcon } from "~/constants/icons";
import { useTranslation } from "~/lib/i18n";

export default function Index() {
  const { t } = useTranslation("marketing");

  return (
    <div className="relative flex min-h-[calc(100vh-10rem)] w-full flex-col">
      <Hero />
      <div className="absolute top-1/4 -left-4 flex -translate-x-full flex-col items-center gap-1 text-sm max-lg:hidden">
        <p className="text-base-content/80">{t("marketing.home.arrowHint")}</p>
        <SpiralArrowIcon />
      </div>
      <Features />
      <DemoSteps />
      <FAQ />
      <Testimonials />
      <CTA />
    </div>
  );
}
