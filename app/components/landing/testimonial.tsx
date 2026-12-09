import { StarFilledIcon } from "@radix-ui/react-icons";
import { QuoteIcon } from "~/constants/icons";
import { useTranslation } from "~/lib/i18n";
import SectionTitle from "../layout/section-title";

interface Testimonial {
  content: string;
  designation: string;
  id: number;
  name: string;
  star: number;
}

const SingleTestimonial = ({ testimonial }: { testimonial: Testimonial }) => {
  const { star, name, content, designation } = testimonial;

  const ratingIcons: React.ReactElement[] = [];

  for (let index = 0; index < star; index++) {
    ratingIcons.push(
      <StarFilledIcon
        aria-hidden="true"
        className="h-6 w-6 text-yellow-500"
        key={`star-${name}-${index}`}
      />
    );
  }

  return (
    <div className="w-full md:w-1/2 md:px-2 lg:w-1/3">
      <div className="rounded-xl bg-card px-4 py-8 shadow-lg sm:px-8">
        <div className="mb-4 flex items-center gap-1">{ratingIcons}</div>

        <p className="mb-6 text-base">
          <QuoteIcon />
          {content}
        </p>

        <div className="flex items-center gap-4">
          <div className="h-12 w-12 overflow-hidden rounded-full">
            <img
              alt={name}
              height={48}
              loading="lazy"
              src={`https://api.dicebear.com/9.x/avataaars/svg?seed=${name.split(" ")[0]}`}
              width={48}
            />
          </div>

          <div>
            <h3 className="font-semibold text-sm">{name}</h3>
            <p className="text-secondary-foreground text-xs">{designation}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

const Testimonials = () => {
  const { t } = useTranslation("marketing");

  const testimonialData = [
    {
      id: 1,
      name: t("marketing.testimonials.1.name"),
      designation: t("marketing.testimonials.1.designation"),
      content: t("marketing.testimonials.1.content"),
      star: 5,
    },
    {
      id: 2,
      name: t("marketing.testimonials.2.name"),
      designation: t("marketing.testimonials.2.designation"),
      content: t("marketing.testimonials.2.content"),
      star: 5,
    },
    {
      id: 3,
      name: t("marketing.testimonials.3.name"),
      designation: t("marketing.testimonials.3.designation"),
      content: t("marketing.testimonials.3.content"),
      star: 5,
    },
  ];

  return (
    <section className="bg-muted py-16">
      <div className="container">
        <SectionTitle
          center
          highlighted={t("marketing.testimonials.highlighted")}
          paragraph={t("marketing.testimonials.paragraph")}
          subtitle={t("marketing.testimonials.subtitle")}
          title={t("marketing.testimonials.title")}
          width="640px"
        />

        <div className="mt-14 flex flex-wrap gap-y-8 lg:mt-20">
          {testimonialData.map((testimonial) => (
            <SingleTestimonial key={testimonial.id} testimonial={testimonial} />
          ))}
        </div>
      </div>
    </section>
  );
};

export default Testimonials;
