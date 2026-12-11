import {
  CheckCircledIcon,
  DashboardIcon,
  FileTextIcon,
  HeartFilledIcon,
  LayersIcon,
  LockClosedIcon,
  MixIcon,
  RocketIcon,
} from "@radix-ui/react-icons";
import { useTranslation } from "~/lib/i18n";

function Features() {
  const { t } = useTranslation("marketing");

  const features = [
    {
      key: "easy",
      name: t("marketing.features.easy.name"),
      description: t("marketing.features.easy.description"),
      icon: RocketIcon,
    },
    {
      key: "remix",
      name: t("marketing.features.remix.name"),
      description: t("marketing.features.remix.description"),
      icon: HeartFilledIcon,
    },
    {
      key: "auth",
      name: t("marketing.features.auth.name"),
      description: t("marketing.features.auth.description"),
      icon: LockClosedIcon,
    },
    {
      key: "typescript",
      name: t("marketing.features.typescript.name"),
      description: t("marketing.features.typescript.description"),
      icon: CheckCircledIcon,
    },
    {
      key: "integrations",
      name: t("marketing.features.integrations.name"),
      description: t("marketing.features.integrations.description"),
      icon: MixIcon,
    },
    {
      key: "components",
      name: t("marketing.features.components.name"),
      description: t("marketing.features.components.description"),
      icon: LayersIcon,
    },
    {
      key: "docs",
      name: t("marketing.features.docs.name"),
      description: t("marketing.features.docs.description"),
      icon: FileTextIcon,
    },
    {
      key: "payments",
      name: t("marketing.features.payments.name"),
      description: t("marketing.features.payments.description"),
      icon: DashboardIcon,
    },
  ];

  return (
    <div className="bg-background py-24 sm:py-32">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-2xl lg:text-center">
          <h2 className="font-semibold text-base text-secondary-foreground leading-7">
            {t("marketing.features.eyebrow")}
          </h2>
          <p className="mt-2 font-bold text-3xl text-gray-900 tracking-tight sm:text-4xl sm:leading-tight dark:text-gray-100">
            {t("marketing.features.title")}
          </p>
        </div>
        <div className="mx-auto mt-16 max-w-2xl sm:mt-20 lg:mt-24 lg:max-w-5xl">
          <dl className="grid max-w-xl grid-cols-1 gap-x-8 gap-y-10 sm:grid-cols-2 lg:max-w-none lg:gap-y-16">
            {features.map((feature) => (
              <div className="relative pl-16" key={feature.key}>
                <dt className="font-semibold text-base text-gray-900 leading-7 dark:text-gray-100">
                  <div className="absolute top-0 left-0 flex h-10 w-10 items-center justify-center rounded-lg bg-primary">
                    <feature.icon
                      aria-hidden="true"
                      className="h-5 w-5 text-primary-foreground"
                    />
                  </div>
                  {feature.name}
                </dt>
                <dd className="mt-2 text-base text-gray-600 leading-7 dark:text-gray-300">
                  {feature.description}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}

export default Features;
