import { InstitutionType } from "@prisma/client";
import { z } from "zod";

export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

// Sending null clears a field back to its default
const text = (min: number, max: number) => z.string().trim().min(min).max(max).nullable().optional();

const hexColor = z
  .string()
  .trim()
  .regex(HEX_COLOR, { message: "must be a hex colour like #059669" })
  .transform((value) => value.toUpperCase())
  .nullable()
  .optional();

const academicSession = z
  .string()
  .trim()
  .regex(/^\d{4}\/\d{4}$/, { message: "must be a session like 2024/2025" })
  .refine(
    (value) => {
      const [start, end] = value.split("/").map(Number);
      return end === start + 1;
    },
    { message: "the second year must follow the first, like 2024/2025" },
  )
  .nullable()
  .optional();

const section = <T extends z.ZodRawShape>(shape: T) =>
  z.strictObject(shape).refine((value) => Object.keys(value).length > 0, {
    message: "Send at least one field in this section, or leave the section out",
  });

/**
 * Settings an administrator can change, grouped like the Settings page tabs.
 * Only the fields sent are changed. Images (logo, receipt crest, signature)
 * have their own upload endpoints.
 */
export const updateBusinessPreferencesSchema = z
  .strictObject({
    branding: section({
      name: text(2, 100),
      tagline: text(2, 100),
      primaryColor: hexColor,
      secondaryColor: hexColor,
    }).optional(),
    receipt: section({
      subtitle: text(2, 150),
      watermarkText: text(2, 40),
      showWatermark: z.boolean().nullable().optional(),
      addressLine1: text(2, 255),
      addressLine2: text(2, 255),
      signatoryTitle: text(2, 60),
      signatoryName: text(2, 100),
    }).optional(),
    contact: section({
      email: z.email({ message: "must be a valid email address" }).max(255).nullable().optional(),
      phone: z
        .string()
        .trim()
        .regex(/^\+?[0-9 ()-]{7,20}$/, { message: "must be a valid phone number" })
        .nullable()
        .optional(),
      website: z
        .url({ protocol: /^https?$/, message: "must be a web address starting with http:// or https://" })
        .max(255)
        .nullable()
        .optional(),
      address: text(5, 500),
    }).optional(),
    academic: section({
      institutionType: z.enum(InstitutionType).nullable().optional(),
      session: academicSession,
      term: text(2, 50),
    }).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: "Send at least one setting to change",
  });

export type UpdateBusinessPreferencesInput = z.infer<typeof updateBusinessPreferencesSchema>;

/** The image kinds in the URL, e.g. /preferences/images/receipt-crest */
export const PREFERENCE_IMAGE_SLUGS = {
  logo: "logo",
  "receipt-crest": "receipt_crest",
  signature: "signature",
} as const;

export type PreferenceImageSlug = keyof typeof PREFERENCE_IMAGE_SLUGS;

// A business ID in the URL, for the public settings endpoint
export const businessIdParamsSchema = z.object({
  businessId: z.string().regex(/^[1-9]\d{0,18}$/, { message: "must be a positive whole number" }),
});

export const preferenceImageParamsSchema = z.object({
  kind: z.enum(Object.keys(PREFERENCE_IMAGE_SLUGS) as [PreferenceImageSlug, ...PreferenceImageSlug[]], {
    message: "must be logo, receipt-crest or signature",
  }),
});
