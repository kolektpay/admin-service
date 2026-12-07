import { InstitutionType, PreferenceImageKind, Prisma } from "@prisma/client";

import prisma from "../config/database";
import { AdminActor } from "../interfaces/admin.interfaces";
import { AppError } from "../middleware/error.middleware";
import { AuditModel } from "../models/audit.model";
import {
  PREFERENCE_IMAGE_SLUGS,
  PreferenceImageSlug,
  UpdateBusinessPreferencesInput,
} from "../validations/businessPreferences.schema";

/**
 * Which column each request field is stored in, grouped like the Settings
 * page tabs.
 */
const FIELD_COLUMNS = {
  branding: {
    name: "displayName",
    tagline: "tagline",
    primaryColor: "primaryColor",
    secondaryColor: "secondaryColor",
  },
  receipt: {
    subtitle: "receiptSubtitle",
    watermarkText: "receiptWatermarkText",
    showWatermark: "receiptShowWatermark",
    addressLine1: "receiptAddressLine1",
    addressLine2: "receiptAddressLine2",
    signatoryTitle: "receiptSignatoryTitle",
    signatoryName: "receiptSignatoryName",
  },
  contact: {
    email: "contactEmail",
    phone: "contactPhone",
    website: "website",
    address: "address",
  },
  academic: {
    institutionType: "institutionType",
    session: "academicSession",
    term: "academicTerm",
  },
} as const;

type Section = keyof typeof FIELD_COLUMNS;
type Column = {
  [S in Section]: (typeof FIELD_COLUMNS)[S][keyof (typeof FIELD_COLUMNS)[S]];
}[Section];

/**
 * Used for any setting a business has not set. The name and contact details
 * fall back to what the business registered with instead.
 */
export const DEFAULT_BUSINESS_PREFERENCES = {
  // Emerald, the first preset theme
  primaryColor: "#059669",
  secondaryColor: "#047857",
  receiptWatermarkText: "OFFICIAL RECEIPT",
  receiptShowWatermark: true,
  receiptSignatoryTitle: "Cashier's Signature",
  institutionType: "k12" as InstitutionType,
};

export const MAX_IMAGE_BYTES = 1024 * 1024;

export const IMAGE_ROUTE = "/api/v1/admin/preferences/images";

const preferencesSelect = {
  ...(Object.fromEntries(
    Object.values(FIELD_COLUMNS).flatMap((columns) => Object.values(columns).map((column) => [column, true])),
  ) as Record<Column, true>),
  updatedAt: true,
  updatedByUser: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.BusinessPreferencesSelect;

type PreferencesRow = Prisma.BusinessPreferencesGetPayload<{ select: typeof preferencesSelect }>;

// Everything except the bytes, which are only read to serve the image
const imageInfoSelect = {
  kind: true,
  mimeType: true,
  size: true,
  updatedAt: true,
} satisfies Prisma.BusinessPreferenceImagesSelect;

type ImageInfo = Prisma.BusinessPreferenceImagesGetPayload<{ select: typeof imageInfoSelect }> & {
  data?: Uint8Array;
};

const businessSelect = {
  id: true,
  name: true,
  businessEmail: true,
  phoneNumber: true,
  address: true,
} satisfies Prisma.BusinessesSelect;

type Business = Prisma.BusinessesGetPayload<{ select: typeof businessSelect }>;

const SLUG_BY_KIND = Object.fromEntries(
  Object.entries(PREFERENCE_IMAGE_SLUGS).map(([slug, kind]) => [kind, slug]),
) as Record<PreferenceImageKind, PreferenceImageSlug>;

// How an image change is named in the audit log
const IMAGE_FIELD: Record<PreferenceImageKind, string> = {
  logo: "branding.logo",
  receipt_crest: "receipt.crest",
  signature: "receipt.signature",
};

const IMAGE_LABEL: Record<PreferenceImageKind, string> = {
  logo: "logo",
  receipt_crest: "receipt crest",
  signature: "signature",
};

const businessNotFoundError = () => new AppError("Business not found", 404, "BUSINESS_NOT_FOUND");

const imageNotFoundError = (kind: PreferenceImageKind) =>
  new AppError(`This business has no ${IMAGE_LABEL[kind]}`, 404, "IMAGE_NOT_FOUND");

const toImage = (image: ImageInfo | undefined) =>
  image
    ? {
        // ?v= changes with every upload, so a cached old image is never shown
        url: `${IMAGE_ROUTE}/${SLUG_BY_KIND[image.kind]}?v=${image.updatedAt.getTime()}`,
        mimeType: image.mimeType,
        size: image.size,
        updatedAt: image.updatedAt,
        // Only on GET /preferences, so the page can show it as an img src
        // straight away; save responses leave it out to stay small
        ...(image.data && {
          dataUrl: `data:${image.mimeType};base64,${Buffer.from(image.data).toString("base64")}`,
        }),
      }
    : null;

/** Stored settings over the defaults, grouped like the Settings page tabs. */
const toPreferencesRecord = (business: Business, row: PreferencesRow | null, images: ImageInfo[]) => {
  const image = (kind: PreferenceImageKind) => toImage(images.find((i) => i.kind === kind));
  const contactAddress = row?.address ?? business.address ?? null;

  return {
    businessId: business.id,
    businessName: business.name,
    branding: {
      name: row?.displayName ?? business.name,
      tagline: row?.tagline ?? null,
      primaryColor: row?.primaryColor ?? DEFAULT_BUSINESS_PREFERENCES.primaryColor,
      secondaryColor: row?.secondaryColor ?? DEFAULT_BUSINESS_PREFERENCES.secondaryColor,
      logo: image("logo"),
    },
    receipt: {
      crest: image("receipt_crest"),
      subtitle: row?.receiptSubtitle ?? null,
      watermarkText: row?.receiptWatermarkText ?? DEFAULT_BUSINESS_PREFERENCES.receiptWatermarkText,
      showWatermark: row?.receiptShowWatermark ?? DEFAULT_BUSINESS_PREFERENCES.receiptShowWatermark,
      addressLine1: row?.receiptAddressLine1 ?? contactAddress,
      addressLine2: row?.receiptAddressLine2 ?? null,
      signatoryTitle: row?.receiptSignatoryTitle ?? DEFAULT_BUSINESS_PREFERENCES.receiptSignatoryTitle,
      signatoryName: row?.receiptSignatoryName ?? null,
      signature: image("signature"),
    },
    contact: {
      email: row?.contactEmail ?? business.businessEmail ?? null,
      phone: row?.contactPhone ?? business.phoneNumber ?? null,
      website: row?.website ?? null,
      address: contactAddress,
    },
    academic: {
      institutionType: row?.institutionType ?? DEFAULT_BUSINESS_PREFERENCES.institutionType,
      session: row?.academicSession ?? null,
      term: row?.academicTerm ?? null,
    },
    customized: row !== null || images.length > 0,
    updatedAt: row?.updatedAt ?? null,
    updatedBy: row?.updatedByUser
      ? {
          id: row.updatedByUser.id,
          name: `${row.updatedByUser.firstName} ${row.updatedByUser.lastName}`.trim(),
        }
      : null,
  };
};

export type BusinessPreferencesRecord = ReturnType<typeof toPreferencesRecord>;

const findBusiness = async (businessId: bigint, db: Prisma.TransactionClient = prisma) => {
  const business = await db.businesses.findFirst({
    where: { id: businessId, deletedAt: null },
    select: businessSelect,
  });
  if (!business) throw businessNotFoundError();
  return business;
};

const findPreferences = (businessId: bigint, db: Prisma.TransactionClient = prisma) =>
  db.businessPreferences.findUnique({ where: { businessId }, select: preferencesSelect });

const findImages = (businessId: bigint, db: Prisma.TransactionClient, withData: boolean) =>
  db.businessPreferenceImages.findMany({
    where: { businessId },
    select: { ...imageInfoSelect, data: withData },
  }) as Promise<ImageInfo[]>;

const loadRecord = async (
  business: Business,
  db: Prisma.TransactionClient = prisma,
  { withImageData = false } = {},
) => {
  const [row, images] = await Promise.all([
    findPreferences(business.id, db),
    findImages(business.id, db, withImageData),
  ]);
  return toPreferencesRecord(business, row, images);
};

// ------------------------------------------------------------------
// Organisation-wide reads
// Each organisation has its own database, and every business in it is one of
// its branches. Preferences are the same across all branches, but they are
// saved under the branch of the admin who saved them. So the GET endpoints use
// the most recently saved settings, and the most recently uploaded image of
// each kind, whichever branch they were saved from.
// ------------------------------------------------------------------

// Only branches that have not been deleted count
const activeBranch = { business: { deletedAt: null } } as const;

/**
 * The branch whose registered name, email, phone and address stand in for any
 * setting not set: the one the settings were saved from, or else the oldest.
 */
const findFallbackBranch = async (businessId: bigint | undefined) => {
  const business = await prisma.businesses.findFirst({
    where: { deletedAt: null, ...(businessId !== undefined && { id: businessId }) },
    orderBy: { id: "asc" },
    select: businessSelect,
  });
  if (!business) throw businessNotFoundError();
  return business;
};

/** The organisation's settings and images, as one record. */
const loadOrganisationRecord = async () => {
  const [row, images] = await Promise.all([
    prisma.businessPreferences.findFirst({
      where: activeBranch,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: { ...preferencesSelect, businessId: true },
    }),
    prisma.businessPreferenceImages.findMany({
      where: activeBranch,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      distinct: ["kind"],
      select: { ...imageInfoSelect, data: true },
    }) as Promise<ImageInfo[]>,
  ]);
  return toPreferencesRecord(await findFallbackBranch(row?.businessId), row, images);
};

/** Records who changed something, which also moves the settings' updatedAt on. */
const touchPreferences = (actor: AdminActor, db: Prisma.TransactionClient) =>
  db.businessPreferences.upsert({
    where: { businessId: actor.businessId },
    create: { businessId: actor.businessId, updatedBy: actor.userId },
    update: { updatedBy: actor.userId },
    select: { id: true },
  });

/**
 * The settings without the receipt section, which has its own endpoint, and
 * without updatedBy: these are served without a token, so they must not name
 * the admin who last changed them.
 */
export type BusinessSettingsRecord = Omit<BusinessPreferencesRecord, "receipt" | "updatedBy">;

/** How receipts look: the receipt section, with the names a receipt is headed with. */
export type ReceiptPreferencesRecord = Pick<BusinessPreferencesRecord, "businessId" | "businessName" | "receipt"> & {
  displayName: string;
  updatedAt: Date | null;
};

/**
 * The organisation's settings, the same for every branch, with defaults for
 * anything not set and each uploaded image included as a data URL. Public: no
 * token is needed, so receipt settings (from getReceiptPreferences) and
 * updatedBy are left out.
 */
export const getBusinessPreferences = async (): Promise<BusinessSettingsRecord> => {
  const record = await loadOrganisationRecord();
  const { receipt, updatedBy, ...settings } = record;
  void receipt;
  void updatedBy;
  return settings;
};

/**
 * The organisation's receipt settings (crest, subtitle, watermark, address
 * lines, signatory and signature), the same for every branch, with defaults
 * for anything not set and each image included as a data URL.
 */
export const getReceiptPreferences = async (): Promise<ReceiptPreferencesRecord> => {
  const record = await loadOrganisationRecord();
  return {
    businessId: record.businessId,
    businessName: record.businessName,
    displayName: record.branding.name,
    receipt: record.receipt,
    updatedAt: record.updatedAt,
  };
};

/**
 * Change only the settings sent; null puts one back to its default. The audit
 * row records which fields changed, and nothing is written when nothing did.
 */
export const updateBusinessPreferences = async (
  actor: AdminActor,
  input: UpdateBusinessPreferencesInput,
): Promise<BusinessPreferencesRecord> =>
  prisma.$transaction(async (tx) => {
    const business = await findBusiness(actor.businessId, tx);
    const existing = await findPreferences(actor.businessId, tx);

    const data: Partial<Record<Column, unknown>> = {};
    const changedFields: string[] = [];
    for (const [section, fields] of Object.entries(input) as [Section, Record<string, unknown>][]) {
      for (const [field, value] of Object.entries(fields ?? {})) {
        const column = (FIELD_COLUMNS[section] as Record<string, Column>)[field];
        data[column] = value ?? null;
        if ((existing?.[column] ?? null) !== (value ?? null)) changedFields.push(`${section}.${field}`);
      }
    }

    if (changedFields.length > 0) {
      const values = data as Prisma.BusinessPreferencesUncheckedUpdateInput;
      await tx.businessPreferences.upsert({
        where: { businessId: actor.businessId },
        create: { ...(values as object), businessId: actor.businessId, updatedBy: actor.userId },
        update: { ...values, updatedBy: actor.userId },
        select: { id: true },
      });
      await AuditModel.logPreferencesUpdated(actor, changedFields, tx);
    }
    return loadRecord(business, tx);
  });

/** Put every setting and image back to the defaults. */
export const resetBusinessPreferences = async (actor: AdminActor): Promise<BusinessPreferencesRecord> =>
  prisma.$transaction(async (tx) => {
    const business = await findBusiness(actor.businessId, tx);
    const where = { businessId: actor.businessId };
    const [settings, images] = [
      await tx.businessPreferences.deleteMany({ where }),
      await tx.businessPreferenceImages.deleteMany({ where }),
    ];
    if (settings.count + images.count > 0) await AuditModel.logPreferencesReset(actor, tx);
    return toPreferencesRecord(business, null, []);
  });

/**
 * The image type, read from the file's first bytes rather than trusting the
 * name or Content-Type the browser sent. Only PNG, JPEG and WebP are accepted:
 * SVG can carry scripts, so it is never stored.
 */
export const detectImageType = (bytes: Buffer): "image/png" | "image/jpeg" | "image/webp" | null => {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
};

/** Store an image (logo, receipt crest or signature) in place of any existing one. */
export const uploadPreferenceImage = async (
  actor: AdminActor,
  kind: PreferenceImageKind,
  file: Buffer | undefined,
): Promise<BusinessPreferencesRecord> => {
  if (!file || file.length === 0) {
    throw new AppError('Attach the image in the "image" field', 400, "IMAGE_REQUIRED");
  }
  if (file.length > MAX_IMAGE_BYTES) {
    throw new AppError("The image must be 1 MB or smaller", 413, "IMAGE_TOO_LARGE");
  }
  const mimeType = detectImageType(file);
  if (!mimeType) {
    throw new AppError("The image must be a PNG, JPEG or WebP file", 415, "UNSUPPORTED_IMAGE_TYPE");
  }

  return prisma.$transaction(async (tx) => {
    const business = await findBusiness(actor.businessId, tx);
    const image = { data: Uint8Array.from(file), mimeType, size: file.length, updatedBy: actor.userId };
    await tx.businessPreferenceImages.upsert({
      where: { businessId_kind: { businessId: actor.businessId, kind } },
      create: { ...image, businessId: actor.businessId, kind },
      update: image,
      select: { id: true },
    });
    await touchPreferences(actor, tx);
    await AuditModel.logPreferencesUpdated(actor, [IMAGE_FIELD[kind]], tx);
    return loadRecord(business, tx);
  });
};

/** Remove one image, leaving the other settings as they are. */
export const removePreferenceImage = async (
  actor: AdminActor,
  kind: PreferenceImageKind,
): Promise<BusinessPreferencesRecord> =>
  prisma.$transaction(async (tx) => {
    const business = await findBusiness(actor.businessId, tx);
    const { count } = await tx.businessPreferenceImages.deleteMany({
      where: { businessId: actor.businessId, kind },
    });
    if (count === 0) throw imageNotFoundError(kind);

    await touchPreferences(actor, tx);
    await AuditModel.logPreferencesUpdated(actor, [IMAGE_FIELD[kind]], tx);
    return loadRecord(business, tx);
  });

/** The image itself, for the admin frontend to display. */
/** The organisation's image of this kind: the most recent upload from any branch. */
export const getPreferenceImage = async (kind: PreferenceImageKind) => {
  const image = await prisma.businessPreferenceImages.findFirst({
    where: { ...activeBranch, kind },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: { data: true, mimeType: true, updatedAt: true },
  });
  if (!image) throw imageNotFoundError(kind);
  return { bytes: Buffer.from(image.data), mimeType: image.mimeType, updatedAt: image.updatedAt };
};
