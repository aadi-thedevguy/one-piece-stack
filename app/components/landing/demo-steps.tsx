import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { useTranslation } from "~/lib/i18n";

function DemoSteps() {
  const { t } = useTranslation("marketing");

  const featuresTabData = [
    {
      id: "tabOne",
      title: t("marketing.demo.tabOne.title"),
      desc1: t("marketing.demo.tabOne.desc1"),
      desc2: t("marketing.demo.tabOne.desc2"),
    },
    {
      id: "tabTwo",
      title: t("marketing.demo.tabTwo.title"),
      desc1: t("marketing.demo.tabTwo.desc1"),
      desc2: t("marketing.demo.tabTwo.desc2"),
    },
    {
      id: "tabThree",
      title: t("marketing.demo.tabThree.title"),
      desc1: t("marketing.demo.tabThree.desc1"),
      desc2: t("marketing.demo.tabThree.desc2"),
    },
  ];

  return (
    <Tabs
      className="mx-auto max-w-(--breakpoint-xl) pt-16 pb-20"
      defaultValue={featuresTabData[0].id}
    >
      <TabsList className="mb-15 flex min-h-fit w-full flex-col gap-2 overflow-x-hidden rounded-lg lg:h-9 lg:flex-row lg:gap-0 lg:border lg:shadow-lg">
        {featuresTabData.map((item, i) => (
          <TabsTrigger
            className="flex h-full w-full cursor-pointer justify-start"
            key={item.id}
            value={item.id}
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-[50%] border">
              <span className="font-medium text-muted-foreground">
                0{i + 1}
              </span>
            </div>
            <p className="font-medium text-sm xl:text-base">{item.title}</p>
          </TabsTrigger>
        ))}
      </TabsList>
      {featuresTabData.map((feature) => (
        <TabsContent key={feature.id} value={feature.id}>
          <div className="flex items-center gap-8 bg-background lg:gap-19">
            <div className="md:w-1/2">
              <h2 className="mb-7 font-bold text-3xl">{feature.title}</h2>
              <p className="mb-5">{feature.desc1}</p>
              <p className="w-11/12">{feature.desc2}</p>
            </div>
            <div className="mx-auto hidden aspect-square max-w-137.5 rounded-lg md:block md:w-1/2">
              <img
                alt={feature.title}
                height={300}
                loading="lazy"
                src={`https://api.dicebear.com/9.x/notionists/svg?seed=${feature.id}`}
                width={300}
              />
            </div>
          </div>
        </TabsContent>
      ))}
    </Tabs>
  );
}

export default DemoSteps;
