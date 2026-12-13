import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "~/components/ui/accordion";
import { useTranslation } from "~/lib/i18n";
import SectionTitle from "../layout/section-title";

function FAQ() {
  const { t } = useTranslation("marketing");

  const faqData = [
    {
      question: t("marketing.faq.q1"),
      answer: t("marketing.faq.a1"),
    },
    {
      question: t("marketing.faq.q2"),
      answer: t("marketing.faq.a2"),
    },
  ];

  return (
    <div className="mx-auto mb-24 flex w-full flex-wrap justify-between bg-background py-20">
      <div className="w-full lg:w-1/2">
        <SectionTitle
          highlighted={t("marketing.faq.highlighted")}
          subtitle={t("marketing.faq.subtitle")}
          title={t("marketing.faq.title")}
        />
      </div>

      <Accordion className="w-full lg:w-1/2" collapsible type="single">
        {faqData.map((item) => (
          <AccordionItem key={item.question} value={item.question}>
            <AccordionTrigger className="py-8 text-xl hover:no-underline">
              {item.question}
            </AccordionTrigger>
            <AccordionContent className="border-t px-2 py-8 text-lg text-muted-foreground">
              <p>{item.answer}</p>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  );
}

export default FAQ;
