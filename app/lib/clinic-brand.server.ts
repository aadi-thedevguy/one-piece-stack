import { prisma } from "~/lib/db.server";

const MAX_LOGO_BYTES = 500_000;
const MAX_HERO_BYTES = 2_000_000;
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47] as const;

export interface ClinicBrand {
  address: string;
  email: string;
  logoBytes: Uint8Array | null;
  logoContentType: string | null;
  name: string;
  phone: string;
  slug: string;
  website: string;
}

export async function loadClinicBrand(organisationId: string) {
  const organisation = await prisma.organisation.findUniqueOrThrow({
    where: { id: organisationId },
    select: {
      name: true,
      slug: true,
      clinic: {
        select: {
          address: true,
          email: true,
          logoBytes: true,
          logoContentType: true,
          phone: true,
          website: true,
        },
      },
    },
  });
  return {
    address: organisation.clinic?.address ?? "",
    email: organisation.clinic?.email ?? "",
    logoBytes: organisation.clinic?.logoBytes ?? null,
    logoContentType: organisation.clinic?.logoContentType ?? null,
    name: organisation.name,
    phone: organisation.clinic?.phone ?? "",
    slug: organisation.slug,
    website: organisation.clinic?.website ?? "",
  } satisfies ClinicBrand;
}

export async function readClinicImage(
  file: File,
  kind: "hero" | "logo"
): Promise<{ bytes: Uint8Array<ArrayBuffer>; contentType: string }> {
  const maxBytes = kind === "logo" ? MAX_LOGO_BYTES : MAX_HERO_BYTES;
  if (file.size <= 0 || file.size > maxBytes) {
    throw new Error(
      kind === "logo"
        ? "Upload a logo smaller than 500 KB."
        : "Upload a hero image smaller than 2 MB."
    );
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const contentType = imageContentType(bytes);
  if (!contentType) {
    throw new Error("Upload a PNG or JPEG image.");
  }
  return { bytes, contentType };
}

export function imageContentType(bytes: Uint8Array) {
  if (PNG_MAGIC.every((value, index) => bytes[index] === value)) {
    return "image/png";
  }
  if (JPEG_MAGIC.every((value, index) => bytes[index] === value)) {
    return "image/jpeg";
  }
  return null;
}

export function clinicImageResponse(
  bytes: Uint8Array | null | undefined,
  contentType: string | null | undefined
) {
  if (!(bytes && contentType)) {
    throw new Response("Image not found", { status: 404 });
  }
  return new Response(Buffer.from(bytes), {
    headers: {
      "Cache-Control": "public, max-age=300",
      "Content-Type": contentType,
    },
  });
}
