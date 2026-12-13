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
    <div className="flex min-h-[calc(100vh-10rem)] w-full flex-col">
      <Hero />
      <div className="mx-auto flex items-center justify-center gap-2 py-4 text-muted-foreground text-sm">
        <p>{t("marketing.home.arrowHint")}</p>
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
