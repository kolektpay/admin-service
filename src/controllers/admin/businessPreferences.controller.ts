import { Request, Response } from "express";

import { AdminActor } from "../../interfaces/admin.interfaces";
import {
  getBusinessPreferences,
  getPreferenceImage,
  getReceiptPreferences,
  removePreferenceImage,
  resetBusinessPreferences,
  updateBusinessPreferences,
  uploadPreferenceImage,
} from "../../services/businessPreferences.service";
import { extractRequestMetadata } from "../../utils/request.metadata";
import { successResponse } from "../../utils/response.util";
import {
  PREFERENCE_IMAGE_SLUGS,
  PreferenceImageSlug,
  UpdateBusinessPreferencesInput,
} from "../../validations/businessPreferences.schema";

// requireBusinessContext has already taken the business ID from the token
const getActor = (req: Request): AdminActor => ({
  userId: req.userId as string,
  businessId: req.businessId as bigint,
  ip: extractRequestMetadata(req).ip,
});

// validateRequest has already checked :kind
const getImageKind = (req: Request) => PREFERENCE_IMAGE_SLUGS[req.params.kind as PreferenceImageSlug];

/**
 * @swagger
 * components:
 *   schemas:
 *     PreferenceImage:
 *       type: object
 *       nullable: true
 *       description: null when nothing has been uploaded
 *       properties:
 *         url: { type: string, example: "/api/v1/admin/preferences/images/logo?v=1764064800000", description: Fetch with the access token. The v value changes with every upload }
 *         mimeType: { type: string, enum: [image/png, image/jpeg, image/webp] }
 *         size: { type: integer, example: 48213, description: Bytes }
 *         updatedAt: { type: string, format: date-time }
 *         dataUrl: { type: string, example: "data:image/png;base64,iVBORw0KGgo...", description: Only in GET /api/v1/admin/preferences. The image itself, ready to use as an img src }
 *     BusinessPreferences:
 *       type: object
 *       description: Grouped like the Settings page tabs. Unset settings come back as their defaults
 *       properties:
 *         businessId: { type: integer, example: 12 }
 *         businessName: { type: string, example: G Schools Ltd, description: The registered business name }
 *         branding:
 *           type: object
 *           properties:
 *             name: { type: string, example: G Schools, description: The registered business name until one is set }
 *             tagline: { type: string, nullable: true, example: Excellence & Integrity }
 *             primaryColor: { type: string, example: "#059669", description: Defaults to Emerald }
 *             secondaryColor: { type: string, example: "#047857" }
 *             logo: { $ref: '#/components/schemas/PreferenceImage' }
 *         receipt:
 *           type: object
 *           properties:
 *             crest: { $ref: '#/components/schemas/PreferenceImage' }
 *             subtitle: { type: string, nullable: true, example: "(Day Care, Nursery and Primary)" }
 *             watermarkText: { type: string, example: OFFICIAL RECEIPT }
 *             showWatermark: { type: boolean, example: true }
 *             addressLine1: { type: string, nullable: true, example: "23, Odofin Street, Olodi-Apapa, Lagos.", description: The institution address until one is set }
 *             addressLine2: { type: string, nullable: true, example: "17, Kudaisi Street, Olodi Apapa - Lagos." }
 *             signatoryTitle: { type: string, example: "Cashier's Signature" }
 *             signatoryName: { type: string, nullable: true, example: Authorized Bursar }
 *             signature: { $ref: '#/components/schemas/PreferenceImage' }
 *         contact:
 *           type: object
 *           description: Email, phone and address fall back to the business's registered details
 *           properties:
 *             email: { type: string, nullable: true, example: bursar@greenwood.edu }
 *             phone: { type: string, nullable: true, example: "+234 800 000 0000" }
 *             website: { type: string, nullable: true, example: "https://www.greenwood.edu.ng" }
 *             address: { type: string, nullable: true, example: "123 Education Lane, Victoria Island, Lagos" }
 *         academic:
 *           type: object
 *           properties:
 *             institutionType: { type: string, enum: [k12, tertiary], default: k12 }
 *             session: { type: string, nullable: true, example: 2024/2025 }
 *             term: { type: string, nullable: true, example: First Term }
 *         customized: { type: boolean, description: false while the business is on all defaults }
 *         updatedAt: { type: string, format: date-time, nullable: true }
 *         updatedBy:
 *           type: object
 *           nullable: true
 *           properties: { id: { type: string, format: uuid }, name: { type: string, example: Jane Smith } }
 *     BusinessPreferencesResponse:
 *       type: object
 *       properties:
 *         success: { type: boolean, example: true }
 *         message: { type: string }
 *         data: { $ref: '#/components/schemas/BusinessPreferences' }
 */

/**
 * @swagger
 * /api/v1/admin/preferences/receipt:
 *   get:
 *     summary: View your business's receipt settings
 *     description: |
 *       How the business's payment receipts look: crest, subtitle, watermark,
 *       address lines, signatory and signature, for the business in your access
 *       token. Unset settings come back as their defaults, and each uploaded
 *       image comes with a dataUrl. Any signed-in admin of the business can call it.
 *     tags: [Preferences]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Receipt settings fetched
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 data:
 *                   type: object
 *                   properties:
 *                     businessId: { type: integer, example: 12 }
 *                     businessName: { type: string, example: G Schools Ltd }
 *                     displayName: { type: string, example: G Schools, description: The name the business shows; the registered name until one is set }
 *                     receipt: { $ref: '#/components/schemas/BusinessPreferences/properties/receipt' }
 *                     updatedAt: { type: string, format: date-time, nullable: true }
 *       401: { description: Unauthorized - Invalid or missing access token }
 *       403: { description: No business in the token }
 *       404: { description: Business not found (BUSINESS_NOT_FOUND) }
 */

/**
 * @swagger
 * /api/v1/admin/preferences/{businessId}:
 *   get:
 *     summary: View a business's settings
 *     description: |
 *       Everything on the Settings page except the receipt settings, for the
 *       business in the URL (receipt settings come from
 *       GET /api/v1/admin/preferences/receipt, which needs the access token).
 *       Public: no access token is needed, so the dashboard can show the
 *       business's branding before anyone signs in. Unset settings come back as
 *       their defaults. Each uploaded image comes with a dataUrl that can be
 *       used directly as an img src. updatedBy is not included.
 *     tags: [Preferences]
 *     security: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema: { type: string, pattern: "^[1-9]\\d{0,18}$", example: "12" }
 *     responses:
 *       200:
 *         description: Settings fetched. The same as BusinessPreferences, without the receipt section and updatedBy
 *         content: { application/json: { schema: { $ref: '#/components/schemas/BusinessPreferencesResponse' } } }
 *       400:
 *         description: businessId is not a positive whole number
 *         content: { application/json: { schema: { $ref: '#/components/schemas/ValidationError' } } }
 *       404: { description: Business not found (BUSINESS_NOT_FOUND) }
 *
 * /api/v1/admin/preferences:
 *   patch:
 *     summary: Save your business's settings
 *     description: |
 *       Send any of the sections, with any of their fields; only those are
 *       changed, so the Save button can send every tab at once. Send null to put
 *       a field back to its default. Images are set through
 *       PUT /api/v1/admin/preferences/images/{kind}. Each change is recorded in
 *       the audit log with the fields that changed. Requires
 *       admin.preferences.update, which only the manager has by default.
 *     tags: [Preferences]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             minProperties: 1
 *             additionalProperties: false
 *             properties:
 *               branding:
 *                 type: object
 *                 additionalProperties: false
 *                 properties:
 *                   name: { type: string, nullable: true, minLength: 2, maxLength: 100 }
 *                   tagline: { type: string, nullable: true, maxLength: 100 }
 *                   primaryColor: { type: string, nullable: true, pattern: "^#[0-9A-Fa-f]{6}$" }
 *                   secondaryColor: { type: string, nullable: true, pattern: "^#[0-9A-Fa-f]{6}$" }
 *               receipt:
 *                 type: object
 *                 additionalProperties: false
 *                 properties:
 *                   subtitle: { type: string, nullable: true, maxLength: 150 }
 *                   watermarkText: { type: string, nullable: true, maxLength: 40 }
 *                   showWatermark: { type: boolean, nullable: true }
 *                   addressLine1: { type: string, nullable: true, maxLength: 255 }
 *                   addressLine2: { type: string, nullable: true, maxLength: 255 }
 *                   signatoryTitle: { type: string, nullable: true, maxLength: 60 }
 *                   signatoryName: { type: string, nullable: true, maxLength: 100 }
 *               contact:
 *                 type: object
 *                 additionalProperties: false
 *                 properties:
 *                   email: { type: string, format: email, nullable: true }
 *                   phone: { type: string, nullable: true }
 *                   website: { type: string, format: uri, nullable: true, description: Must start with http:// or https:// }
 *                   address: { type: string, nullable: true, maxLength: 500 }
 *               academic:
 *                 type: object
 *                 additionalProperties: false
 *                 properties:
 *                   institutionType: { type: string, nullable: true, enum: [k12, tertiary] }
 *                   session: { type: string, nullable: true, example: 2024/2025 }
 *                   term: { type: string, nullable: true, maxLength: 50 }
 *           example:
 *             branding: { name: G Schools, tagline: Excellence & Integrity, primaryColor: "#059669", secondaryColor: "#047857" }
 *             receipt: { subtitle: "(Day Care, Nursery and Primary)", showWatermark: true, signatoryName: Authorized Bursar }
 *             contact: { email: bursar@greenwood.edu, website: "https://www.greenwood.edu.ng" }
 *             academic: { institutionType: k12, session: 2024/2025, term: First Term }
 *     responses:
 *       200:
 *         description: Settings saved
 *         content: { application/json: { schema: { $ref: '#/components/schemas/BusinessPreferencesResponse' } } }
 *       400:
 *         description: Invalid or unknown fields, or an empty body or section
 *         content: { application/json: { schema: { $ref: '#/components/schemas/ValidationError' } } }
 *       401: { description: Unauthorized - Invalid or missing access token }
 *       403: { description: No business in the token, or missing admin.preferences.update }
 *       404: { description: Business not found (BUSINESS_NOT_FOUND) }
 *
 * /api/v1/admin/preferences/reset:
 *   post:
 *     summary: Reset your business's settings to the defaults
 *     description: |
 *       The Reset Defaults button. Removes every setting and every uploaded
 *       image. Requires admin.preferences.update.
 *     tags: [Preferences]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Settings reset
 *         content: { application/json: { schema: { $ref: '#/components/schemas/BusinessPreferencesResponse' } } }
 *       401: { description: Unauthorized - Invalid or missing access token }
 *       403: { description: No business in the token, or missing admin.preferences.update }
 *       404: { description: Business not found (BUSINESS_NOT_FOUND) }
 *
 * /api/v1/admin/preferences/images/{kind}:
 *   parameters:
 *     - in: path
 *       name: kind
 *       required: true
 *       schema: { type: string, enum: [logo, receipt-crest, signature] }
 *       description: logo is the application logo, receipt-crest the crest printed on receipts, signature the cashier's signature
 *   get:
 *     summary: Get one of your business's images
 *     description: |
 *       Returns the image bytes with their Content-Type. Needs the access token,
 *       so fetch it and show it through a blob URL rather than a plain img src.
 *       Any signed-in admin of the business can call it.
 *     tags: [Preferences]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: The image
 *         content:
 *           image/png: { schema: { type: string, format: binary } }
 *           image/jpeg: { schema: { type: string, format: binary } }
 *           image/webp: { schema: { type: string, format: binary } }
 *       304: { description: Unchanged since the ETag sent in If-None-Match }
 *       400: { description: Unknown kind }
 *       401: { description: Unauthorized - Invalid or missing access token }
 *       403: { description: No business in the token }
 *       404: { description: Nothing uploaded for this kind (IMAGE_NOT_FOUND) }
 *   put:
 *     summary: Upload or replace one of your business's images
 *     description: |
 *       Send multipart/form-data with the file in a field named "image". PNG,
 *       JPEG or WebP, at most 1 MB. The type is checked from the file itself,
 *       not its name. SVG is not accepted. Requires admin.preferences.update.
 *     tags: [Preferences]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [image]
 *             properties:
 *               image: { type: string, format: binary }
 *     responses:
 *       200:
 *         description: Image saved
 *         content: { application/json: { schema: { $ref: '#/components/schemas/BusinessPreferencesResponse' } } }
 *       400: { description: Unknown kind, no file, or not sent in the "image" field (IMAGE_REQUIRED, INVALID_UPLOAD) }
 *       401: { description: Unauthorized - Invalid or missing access token }
 *       403: { description: No business in the token, or missing admin.preferences.update }
 *       413: { description: Larger than 1 MB (IMAGE_TOO_LARGE) }
 *       415: { description: Not a PNG, JPEG or WebP image (UNSUPPORTED_IMAGE_TYPE) }
 *   delete:
 *     summary: Remove one of your business's images
 *     description: Leaves the other settings unchanged. Requires admin.preferences.update.
 *     tags: [Preferences]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Image removed
 *         content: { application/json: { schema: { $ref: '#/components/schemas/BusinessPreferencesResponse' } } }
 *       400: { description: Unknown kind }
 *       401: { description: Unauthorized - Invalid or missing access token }
 *       403: { description: No business in the token, or missing admin.preferences.update }
 *       404: { description: Nothing uploaded for this kind (IMAGE_NOT_FOUND) }
 */
// Public: validateRequest has already checked :businessId
export const getBusinessPreferencesHandler = async (req: Request, res: Response): Promise<void> => {
  const preferences = await getBusinessPreferences(BigInt(req.params.businessId as string));
  successResponse(res, "Settings fetched successfully", preferences);
};

export const getReceiptPreferencesHandler = async (req: Request, res: Response): Promise<void> => {
  const receipt = await getReceiptPreferences(getActor(req));
  successResponse(res, "Receipt settings fetched successfully", receipt);
};

export const updateBusinessPreferencesHandler = async (req: Request, res: Response): Promise<void> => {
  const preferences = await updateBusinessPreferences(getActor(req), req.body as UpdateBusinessPreferencesInput);
  successResponse(res, "Settings saved successfully", preferences);
};

export const resetBusinessPreferencesHandler = async (req: Request, res: Response): Promise<void> => {
  const preferences = await resetBusinessPreferences(getActor(req));
  successResponse(res, "Settings reset to defaults", preferences);
};

export const uploadPreferenceImageHandler = async (req: Request, res: Response): Promise<void> => {
  const preferences = await uploadPreferenceImage(getActor(req), getImageKind(req), req.file?.buffer);
  successResponse(res, "Image uploaded successfully", preferences);
};

export const removePreferenceImageHandler = async (req: Request, res: Response): Promise<void> => {
  const preferences = await removePreferenceImage(getActor(req), getImageKind(req));
  successResponse(res, "Image removed successfully", preferences);
};

export const getPreferenceImageHandler = async (req: Request, res: Response): Promise<void> => {
  const image = await getPreferenceImage(getActor(req), getImageKind(req));
  const etag = `"${image.updatedAt.getTime()}"`;

  // Behind a token, so only the admin's own browser may cache it; it must
  // check back each time, which costs a 304 until the image changes
  res.set({
    "Cache-Control": "private, no-cache",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
  });
  if (req.headers["if-none-match"] === etag) {
    res.status(304).end();
    return;
  }
  res.type(image.mimeType).send(image.bytes);
};
