import { StarFilledIcon } from "@radix-ui/react-icons";
import { CheckIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import { useTranslation } from "~/lib/i18n";
import SectionTitle from "../layout/section-title";

const AvatarStack = () => (
  <div className="flex -space-x-4 rtl:space-x-reverse">
    <img
      alt=""
      className="h-10 w-10 rounded-full border-2 border-border"
      height={40}
      src="https://api.dicebear.com/9.x/adventurer/svg"
      width={40}
    />
    <img
      alt=""
      className="h-10 w-10 rounded-full border-2 border-border"
      height={40}
      src="https://api.dicebear.com/9.x/adventurer/svg"
      width={40}
    />
    <img
      alt=""
      className="h-10 w-10 rounded-full border-2 border-border"
      height={40}
      src="https://api.dicebear.com/9.x/adventurer/svg"
      width={40}
    />
    <img
      alt=""
      className="h-10 w-10 rounded-full border-2 border-border"
      height={40}
      src="https://api.dicebear.com/9.x/adventurer/svg"
      width={40}
    />
  </div>
);

const Hero = () => {
  const { t } = useTranslation("marketing");
  const valueProps = [
    t("marketing.hero.value.easy"),
    t("marketing.hero.value.production"),
    t("marketing.hero.value.customize"),
  ];

  return (
    <section className="mx-auto w-full py-12 xl:py-25">
      <div className="flex lg:items-center lg:gap-8 xl:gap-32.5">
        <div className="lg:w-1/2">
          <SectionTitle
            highlighted={t("marketing.hero.highlighted")}
            paragraph={t("marketing.hero.paragraph")}
            title={t("marketing.hero.title")}
          />

          <ul className="my-8 space-y-4 text-left">
            {valueProps.map((feature) => (
              <li className="flex items-center space-x-3" key={feature}>
                <CheckIcon aria-hidden="true" className="text-green-300" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>

          <Button className="mt-10" size="lg" type="button" variant="secondary">
            {t("marketing.hero.cta")}
          </Button>

          <div className="mt-12 flex items-center gap-8">
            <AvatarStack />
            <div className="w-1/2 flex-1">
              <div className="flex items-center gap-1">
                {["a", "b", "c", "d", "e"].map((starKey) => (
                  <StarFilledIcon
                    aria-hidden="true"
                    className="h-4 w-4 text-yellow-500"
                    key={starKey}
                  />
                ))}
              </div>

              <p>{t("marketing.hero.socialProof", { count: 169 })}</p>
            </div>
          </div>
        </div>

        <div className="hidden lg:block lg:w-1/2">
          <div className="relative 2xl:-mr-7.5">
            <img
              alt=""
              className="absolute top-0 -left-11.5"
              height={246}
              src="/images/shape/shape-01.png"
              width={46}
            />
            <img
              alt=""
              className="absolute right-0 bottom-0 z-10"
              height={36.7}
              src="/images/shape/shape-02.svg"
              width={36.9}
            />
            <img
              alt=""
              className="absolute -right-6.5 bottom-0 z-1"
              height={21.66}
              src="/images/shape/shape-03.svg"
              width={21.64}
            />
            <div className="relative aspect-700/444 w-full">
              <img
                alt={t("marketing.hero.highlighted")}
                className="shadow-solid-l dark:hidden"
                height={320}
                src="/images/hero/hero-light.svg"
                width={500}
              />
              <img
                alt={t("marketing.hero.highlighted")}
                className="hidden shadow-solid-l dark:block"
                height={320}
                src="/images/hero/hero-dark.svg"
                width={500}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Hero;
