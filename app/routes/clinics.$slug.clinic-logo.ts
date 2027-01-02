import { clinicImageResponse } from "~/lib/clinic-brand.server";
import { prisma } from "~/lib/db.server";
import type { Route } from "./+types/clinics.$slug.clinic-logo";

export async function loader({ params }: Route.LoaderArgs) {
  const clinic = await prisma.clinic.findFirst({
    where: { onboardingDone: true, organisation: { slug: params.slug } },
    select: { logoBytes: true, logoContentType: true },
  });
  return clinicImageResponse(clinic?.logoBytes, clinic?.logoContentType);
}
