jest.mock("../../src/config/database", () => {
  const mock = {
    businesses: { findFirst: jest.fn() },
    businessPreferences: { findUnique: jest.fn(), findFirst: jest.fn(), upsert: jest.fn(), deleteMany: jest.fn() },
    businessPreferenceImages: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
    auditLogs: { create: jest.fn() },
    $transaction: jest.fn(),
  };
  mock.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(mock));
  return { __esModule: true, default: mock };
});
jest.mock("../../src/services/telegramLogger.service", () => ({
  logExceptionToTelegram: jest.fn().mockResolvedValue(undefined),
}));

import prismaClient from "../../src/config/database";
import { AppError } from "../../src/middleware/error.middleware";
import {
  detectImageType,
  getBusinessPreferences,
  getPreferenceImage,
  getReceiptPreferences,
  removePreferenceImage,
  resetBusinessPreferences,
  updateBusinessPreferences,
  uploadPreferenceImage,
} from "../../src/services/businessPreferences.service";
import {
  preferenceImageParamsSchema,
  updateBusinessPreferencesSchema,
} from "../../src/validations/businessPreferences.schema";

const prisma = prismaClient as unknown as Record<string, Record<string, jest.Mock>>;

const BUSINESS_ID = BigInt(12);
const actor = { userId: "staff-1", businessId: BUSINESS_ID, ip: "127.0.0.1" };

const business = {
  id: BUSINESS_ID,
  name: "G Schools Ltd",
  businessEmail: "info@gschools.ng",
  phoneNumber: "08012345678",
  address: "23, Odofin Street, Lagos",
};

const storedRow = (overrides: Record<string, unknown> = {}) => ({
  displayName: "G Schools",
  tagline: "Excellence & Integrity",
  primaryColor: "#2563EB",
  secondaryColor: null,
  receiptSubtitle: null,
  receiptWatermarkText: null,
  receiptShowWatermark: null,
  receiptAddressLine1: null,
  receiptAddressLine2: null,
  receiptSignatoryTitle: null,
  receiptSignatoryName: null,
  contactEmail: null,
  contactPhone: null,
  website: null,
  address: null,
  institutionType: null,
  academicSession: "2024/2025",
  academicTerm: "First Term",
  updatedAt: new Date("2026-11-25T10:00:00Z"),
  updatedByUser: { id: "staff-1", firstName: "Jane", lastName: "Smith" },
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  prisma.businesses.findFirst.mockResolvedValue(business);
  prisma.businessPreferences.findUnique.mockResolvedValue(null);
  prisma.businessPreferences.findFirst.mockResolvedValue(null);
  prisma.businessPreferenceImages.findMany.mockResolvedValue([]);
  prisma.businessPreferenceImages.findFirst.mockResolvedValue(null);
});

describe("getBusinessPreferences", () => {
  it("returns the defaults, grouped by tab, for a business that has set nothing", async () => {
    const preferences = await getBusinessPreferences();

    expect(preferences).toEqual({
      businessId: BUSINESS_ID,
      businessName: "G Schools Ltd",
      branding: { name: "G Schools Ltd", tagline: null, primaryColor: "#059669", secondaryColor: "#047857", logo: null },
      contact: { email: "info@gschools.ng", phone: "08012345678", website: null, address: "23, Odofin Street, Lagos" },
      academic: { institutionType: "k12", session: null, term: null },
      customized: false,
      updatedAt: null,
    });
  });

  it("fills unset fields with defaults around the stored ones", async () => {
    prisma.businessPreferences.findFirst.mockResolvedValue(storedRow({ receiptShowWatermark: false }));

    const preferences = await getBusinessPreferences();

    expect(preferences.branding).toMatchObject({ name: "G Schools", primaryColor: "#2563EB", secondaryColor: "#047857" });
    expect(preferences.academic).toEqual({ institutionType: "k12", session: "2024/2025", term: "First Term" });
    expect(preferences).toMatchObject({ customized: true });
  });

  it("never names the admin who last changed them, since it is public", async () => {
    prisma.businessPreferences.findFirst.mockResolvedValue(storedRow());

    const preferences = await getBusinessPreferences();

    expect(preferences).not.toHaveProperty("updatedBy");
    expect(preferences).not.toHaveProperty("receipt");
  });

  it("puts each uploaded image in its tab, with the image itself as a data URL", async () => {
    const updatedAt = new Date("2026-11-25T12:00:00Z");
    const bytes = Uint8Array.from([1, 2, 3]);
    prisma.businessPreferenceImages.findMany.mockResolvedValue([
      { kind: "logo", mimeType: "image/png", size: 3, updatedAt, data: bytes },
      { kind: "receipt_crest", mimeType: "image/webp", size: 3, updatedAt, data: bytes },
    ]);

    const preferences = await getBusinessPreferences();

    expect(prisma.businessPreferenceImages.findMany.mock.calls[0][0].select.data).toBe(true);
    expect(preferences.branding.logo).toEqual({
      url: `/api/v1/admin/preferences/images/logo?v=${updatedAt.getTime()}`,
      mimeType: "image/png",
      size: 3,
      updatedAt,
      dataUrl: "data:image/png;base64,AQID",
    });
  });

  it("leaves out the receipt settings, which have their own endpoint", async () => {
    prisma.businessPreferences.findFirst.mockResolvedValue(storedRow({ receiptSignatoryName: "Authorized Bursar" }));

    const preferences = await getBusinessPreferences();

    expect(preferences).not.toHaveProperty("receipt");
  });

  it("uses the most recently saved settings and images of any active branch", async () => {
    await getBusinessPreferences();

    const settingsQuery = prisma.businessPreferences.findFirst.mock.calls[0][0];
    expect(settingsQuery.where).toEqual({ business: { deletedAt: null } });
    expect(settingsQuery.orderBy).toEqual([{ updatedAt: "desc" }, { id: "desc" }]);
    const imagesQuery = prisma.businessPreferenceImages.findMany.mock.calls[0][0];
    expect(imagesQuery.where).toEqual({ business: { deletedAt: null } });
    expect(imagesQuery.distinct).toEqual(["kind"]);
    expect(imagesQuery.orderBy).toEqual([{ updatedAt: "desc" }, { id: "desc" }]);
  });

  it("falls back to the details of the branch the settings were saved from", async () => {
    prisma.businessPreferences.findFirst.mockResolvedValue(storedRow({ businessId: BigInt(7) }));

    await getBusinessPreferences();

    expect(prisma.businesses.findFirst.mock.calls[0][0].where).toEqual({ deletedAt: null, id: BigInt(7) });
  });

  it("falls back to the oldest branch when nothing has been saved", async () => {
    await getBusinessPreferences();

    expect(prisma.businesses.findFirst.mock.calls[0][0]).toMatchObject({
      where: { deletedAt: null },
      orderBy: { id: "asc" },
    });
  });

  it("returns 404 when the database has no active business", async () => {
    prisma.businesses.findFirst.mockResolvedValue(null);

    await expect(getBusinessPreferences()).rejects.toMatchObject({ statusCode: 404, code: "BUSINESS_NOT_FOUND" });
    await expect(getBusinessPreferences()).rejects.toBeInstanceOf(AppError);
  });
});

describe("getReceiptPreferences", () => {
  it("returns the receipt defaults for a business that has set nothing", async () => {
    const receipt = await getReceiptPreferences();

    expect(receipt).toEqual({
      businessId: BUSINESS_ID,
      businessName: "G Schools Ltd",
      displayName: "G Schools Ltd",
      receipt: {
        crest: null,
        subtitle: null,
        watermarkText: "OFFICIAL RECEIPT",
        showWatermark: true,
        addressLine1: "23, Odofin Street, Lagos",
        addressLine2: null,
        signatoryTitle: "Cashier's Signature",
        signatoryName: null,
        signature: null,
      },
      updatedAt: null,
    });
  });

  it("fills unset receipt fields with defaults around the stored ones", async () => {
    prisma.businessPreferences.findFirst.mockResolvedValue(
      storedRow({ receiptShowWatermark: false, receiptSignatoryName: "Authorized Bursar" }),
    );

    const { displayName, receipt } = await getReceiptPreferences();

    expect(displayName).toBe("G Schools");
    expect(receipt).toMatchObject({ showWatermark: false, watermarkText: "OFFICIAL RECEIPT", signatoryName: "Authorized Bursar" });
  });

  it("includes the crest and signature as data URLs, and not the logo", async () => {
    const updatedAt = new Date("2026-11-25T12:00:00Z");
    const bytes = Uint8Array.from([1, 2, 3]);
    prisma.businessPreferenceImages.findMany.mockResolvedValue([
      { kind: "logo", mimeType: "image/png", size: 3, updatedAt, data: bytes },
      { kind: "receipt_crest", mimeType: "image/webp", size: 3, updatedAt, data: bytes },
    ]);

    const result = await getReceiptPreferences();

    expect(result.receipt.crest).toMatchObject({
      url: `/api/v1/admin/preferences/images/receipt-crest?v=${updatedAt.getTime()}`,
      dataUrl: "data:image/webp;base64,AQID",
    });
    expect(result.receipt.signature).toBeNull();
    expect(result).not.toHaveProperty("branding");
  });

  it("uses the organisation's most recently saved settings, from any branch", async () => {
    await getReceiptPreferences();

    expect(prisma.businessPreferences.findFirst.mock.calls[0][0].where).toEqual({ business: { deletedAt: null } });
  });

  it("returns 404 when the database has no active business", async () => {
    prisma.businesses.findFirst.mockResolvedValue(null);

    await expect(getReceiptPreferences()).rejects.toMatchObject({ statusCode: 404, code: "BUSINESS_NOT_FOUND" });
  });
});

describe("updateBusinessPreferences", () => {
  it("saves the fields sent from every tab and logs which ones changed", async () => {
    prisma.businessPreferences.findUnique.mockResolvedValue(storedRow());

    await updateBusinessPreferences(actor, {
      branding: { name: "G Schools", primaryColor: "#059669" },
      receipt: { showWatermark: false },
      academic: { term: "Second Term" },
    });

    expect(prisma.businessPreferences.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { businessId: BUSINESS_ID },
        update: {
          displayName: "G Schools",
          primaryColor: "#059669",
          receiptShowWatermark: false,
          academicTerm: "Second Term",
          updatedBy: "staff-1",
        },
      }),
    );
    expect(prisma.auditLogs.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "preferences.updated",
        targetType: "preferences",
        targetId: "12",
        metadata: {
          targetName: "Preferences",
          changedFields: ["branding.primaryColor", "receipt.showWatermark", "academic.term"],
        },
      }),
    });
  });

  it("clears a field when sent null", async () => {
    prisma.businessPreferences.findUnique.mockResolvedValue(storedRow());

    await updateBusinessPreferences(actor, { branding: { tagline: null } });

    expect(prisma.businessPreferences.upsert.mock.calls[0][0].update).toEqual({ tagline: null, updatedBy: "staff-1" });
  });

  it("writes and logs nothing when nothing changed", async () => {
    prisma.businessPreferences.findUnique.mockResolvedValue(storedRow());

    await updateBusinessPreferences(actor, { branding: { primaryColor: "#2563EB" } });

    expect(prisma.businessPreferences.upsert).not.toHaveBeenCalled();
    expect(prisma.auditLogs.create).not.toHaveBeenCalled();
  });
});

describe("resetBusinessPreferences", () => {
  it("removes the settings and images and logs the reset", async () => {
    prisma.businessPreferences.deleteMany.mockResolvedValue({ count: 1 });
    prisma.businessPreferenceImages.deleteMany.mockResolvedValue({ count: 2 });

    const preferences = await resetBusinessPreferences(actor);

    expect(prisma.businessPreferences.deleteMany).toHaveBeenCalledWith({ where: { businessId: BUSINESS_ID } });
    expect(prisma.businessPreferenceImages.deleteMany).toHaveBeenCalledWith({ where: { businessId: BUSINESS_ID } });
    expect(prisma.auditLogs.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "preferences.reset" }),
    });
    expect(preferences.customized).toBe(false);
  });

  it("logs nothing when already on the defaults", async () => {
    prisma.businessPreferences.deleteMany.mockResolvedValue({ count: 0 });
    prisma.businessPreferenceImages.deleteMany.mockResolvedValue({ count: 0 });

    await resetBusinessPreferences(actor);

    expect(prisma.auditLogs.create).not.toHaveBeenCalled();
  });
});

describe("updateBusinessPreferencesSchema", () => {
  it("accepts settings from several tabs and normalises colour case", () => {
    expect(
      updateBusinessPreferencesSchema.parse({
        branding: { primaryColor: "#05966a", tagline: " Excellence & Integrity " },
        contact: { website: "https://www.greenwood.edu.ng" },
        academic: { institutionType: "tertiary", session: "2024/2025" },
      }),
    ).toEqual({
      branding: { primaryColor: "#05966A", tagline: "Excellence & Integrity" },
      contact: { website: "https://www.greenwood.edu.ng" },
      academic: { institutionType: "tertiary", session: "2024/2025" },
    });
  });

  it("accepts null to clear a field", () => {
    expect(updateBusinessPreferencesSchema.parse({ receipt: { signatoryName: null } })).toEqual({
      receipt: { signatoryName: null },
    });
  });

  it.each([
    [{ branding: { primaryColor: "green" } }],
    [{ branding: { primaryColor: "#FFF" } }],
    [{ academic: { session: "2024/2026" } }],
    [{ academic: { session: "2024-2025" } }],
    [{ academic: { institutionType: "university" } }],
    [{ contact: { website: "javascript:alert(1)" } }],
    [{ contact: { email: "not-an-email" } }],
    [{ receipt: { showWatermark: "yes" } }],
    [{ branding: { logo: "https://example.com/logo.png" } }],
    [{ primaryColor: "#059669" }],
    [{ businessId: 99 }],
    [{ branding: {} }],
    [{}],
  ])("rejects %j", (body) => {
    expect(updateBusinessPreferencesSchema.safeParse(body).success).toBe(false);
  });
});

describe("preferenceImageParamsSchema", () => {
  it.each(["logo", "receipt-crest", "signature"])("accepts %s", (kind) => {
    expect(preferenceImageParamsSchema.safeParse({ kind }).success).toBe(true);
  });

  it("rejects other kinds", () => {
    expect(preferenceImageParamsSchema.safeParse({ kind: "receipt_crest" }).success).toBe(false);
  });
});

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(20)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

describe("detectImageType", () => {
  it.each([
    ["PNG", PNG, "image/png"],
    ["JPEG", JPEG, "image/jpeg"],
    ["WebP", WEBP, "image/webp"],
    ["SVG", SVG, null],
    ["a text file", Buffer.from("hello"), null],
  ])("reads %s from the file's bytes", (_name, bytes, expected) => {
    expect(detectImageType(bytes)).toBe(expected);
  });
});

describe("uploadPreferenceImage", () => {
  it("stores the bytes for that kind with the detected type and size, and logs it", async () => {
    await uploadPreferenceImage(actor, "receipt_crest", PNG);

    const call = prisma.businessPreferenceImages.upsert.mock.calls[0][0];
    expect(call.where).toEqual({ businessId_kind: { businessId: BUSINESS_ID, kind: "receipt_crest" } });
    expect(Buffer.from(call.update.data).equals(PNG)).toBe(true);
    expect(call.update).toMatchObject({ mimeType: "image/png", size: PNG.length, updatedBy: "staff-1" });
    expect(prisma.businessPreferences.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { updatedBy: "staff-1" } }),
    );
    // The upload response leaves the image bytes out
    expect(prisma.businessPreferenceImages.findMany.mock.calls[0][0].select.data).toBe(false);
    expect(prisma.auditLogs.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "preferences.updated",
        metadata: { targetName: "Preferences", changedFields: ["receipt.crest"] },
      }),
    });
  });

  it.each([
    ["no file", undefined, 400, "IMAGE_REQUIRED"],
    ["an empty file", Buffer.alloc(0), 400, "IMAGE_REQUIRED"],
    ["an SVG", SVG, 415, "UNSUPPORTED_IMAGE_TYPE"],
    ["a file over 1 MB", Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]), 413, "IMAGE_TOO_LARGE"],
  ])("rejects %s without saving", async (_name, file, statusCode, code) => {
    await expect(uploadPreferenceImage(actor, "logo", file)).rejects.toMatchObject({ statusCode, code });
    expect(prisma.businessPreferenceImages.upsert).not.toHaveBeenCalled();
  });
});

describe("removePreferenceImage", () => {
  it("removes only that image and logs it", async () => {
    prisma.businessPreferenceImages.deleteMany.mockResolvedValue({ count: 1 });

    await removePreferenceImage(actor, "signature");

    expect(prisma.businessPreferenceImages.deleteMany).toHaveBeenCalledWith({
      where: { businessId: BUSINESS_ID, kind: "signature" },
    });
    expect(prisma.auditLogs.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ metadata: { targetName: "Preferences", changedFields: ["receipt.signature"] } }),
    });
  });

  it("returns 404 when there is no such image", async () => {
    prisma.businessPreferenceImages.deleteMany.mockResolvedValue({ count: 0 });

    await expect(removePreferenceImage(actor, "logo")).rejects.toMatchObject({ statusCode: 404, code: "IMAGE_NOT_FOUND" });
    expect(prisma.auditLogs.create).not.toHaveBeenCalled();
  });
});

describe("getPreferenceImage", () => {
  it("returns the stored image", async () => {
    const updatedAt = new Date();
    prisma.businessPreferenceImages.findFirst.mockResolvedValue({
      data: Uint8Array.from(PNG),
      mimeType: "image/png",
      updatedAt,
    });

    const image = await getPreferenceImage("logo");

    expect(image.bytes.equals(PNG)).toBe(true);
    expect(image).toMatchObject({ mimeType: "image/png", updatedAt });
    expect(prisma.businessPreferenceImages.findFirst.mock.calls[0][0]).toMatchObject({
      where: { business: { deletedAt: null }, kind: "logo" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    });
  });

  it("returns 404 when there is no such image", async () => {
    prisma.businessPreferenceImages.findFirst.mockResolvedValue(null);

    await expect(getPreferenceImage("signature")).rejects.toMatchObject({ statusCode: 404, code: "IMAGE_NOT_FOUND" });
  });
});
