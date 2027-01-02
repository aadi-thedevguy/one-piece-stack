import { loadClinicBrand } from "~/lib/clinic-brand.server";
import { getWaiverByToken } from "~/lib/clinic-waiver.server";
import {
  buildSignedWaiverPdf,
  waiverPdfResponse,
} from "~/lib/clinic-waiver-pdf.server";
import type { Route } from "./+types/waivers.$token.pdf";

export async function loader({ params }: Route.LoaderArgs) {
  const waiver = await getWaiverByToken(params.token);
  if (
    !(
      waiver &&
      waiver.status === "SIGNED" &&
      waiver.signaturePng &&
      waiver.signedAt &&
      waiver.patientAge !== null
    )
  ) {
    throw new Response("Signed waiver not found", { status: 404 });
  }

  const bytes = await buildSignedWaiverPdf({
    body: waiver.body,
    brand: await loadClinicBrand(waiver.organisationId),
    dateOfBirth: waiver.dateOfBirth,
    patientAge: waiver.patientAge,
    patientName: waiver.patientName,
    signaturePng: waiver.signaturePng,
    signedAt: waiver.signedAt,
    title: waiver.title,
  });
  return waiverPdfResponse(bytes, `waiver-${waiver.id}.pdf`);
}
