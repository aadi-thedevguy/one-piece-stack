import { requireClinicPermission } from "~/lib/clinic.server";
import { loadClinicBrand } from "~/lib/clinic-brand.server";
import {
  buildSignedWaiverPdf,
  waiverPdfResponse,
} from "~/lib/clinic-waiver-pdf.server";
import { prisma } from "~/lib/db.server";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/waivers.$waiverId.pdf";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ params, request }: Route.LoaderArgs) {
  const membership = await requireClinicPermission(request, "read:waiver:any");
  const waiver = await prisma.waiverRequest.findFirst({
    where: {
      id: params.waiverId,
      organisationId: membership.organisationId,
      status: "SIGNED",
    },
  });
  if (
    !(waiver?.signaturePng && waiver.signedAt && waiver.patientAge !== null)
  ) {
    throw new Response("Signed waiver not found", { status: 404 });
  }

  const bytes = await buildSignedWaiverPdf({
    body: waiver.body,
    brand: await loadClinicBrand(membership.organisationId),
    dateOfBirth: waiver.dateOfBirth,
    patientAge: waiver.patientAge,
    patientName: waiver.patientName,
    signaturePng: waiver.signaturePng,
    signedAt: waiver.signedAt,
    title: waiver.title,
  });
  return waiverPdfResponse(bytes, `waiver-${waiver.id}.pdf`);
}
