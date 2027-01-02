import { clinicImageResponse } from "~/lib/clinic-brand.server";
import { prisma } from "~/lib/db.server";
import type { Route } from "./+types/clinics.$slug.hero";

export async function loader({ params }: Route.LoaderArgs) {
  const clinic = await prisma.clinic.findFirst({
    where: { onboardingDone: true, organisation: { slug: params.slug } },
    select: { heroBytes: true, heroContentType: true },
  });
  return clinicImageResponse(clinic?.heroBytes, clinic?.heroContentType);
}
