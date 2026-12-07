import { Router } from "express";

import {
  getBusinessPreferencesHandler,
  getPreferenceImageHandler,
  getReceiptPreferencesHandler,
  removePreferenceImageHandler,
  resetBusinessPreferencesHandler,
  updateBusinessPreferencesHandler,
  uploadPreferenceImageHandler,
} from "../../controllers/admin/businessPreferences.controller";
import {
  authenticateJWT,
  requireBusinessContext,
  requirePermission,
} from "../../middleware/auth.middleware";
import { preferenceImageUpload } from "../../middleware/preferenceImageUpload.middleware";
import { validateRequest } from "../../middleware/validation.middleware";
import { asyncHandler } from "../../utils/asyncHandler";
import {
  businessIdParamsSchema,
  preferenceImageParamsSchema,
  updateBusinessPreferencesSchema,
} from "../../validations/businessPreferences.schema";

const router = Router();

const canUpdatePreferences = requirePermission("admin.preferences.update");
const validImageKind = validateRequest("params", preferenceImageParamsSchema);

// ==========================================
// Business Preferences (Settings page) Routes
// GET /:businessId is public, so the dashboard can show a business's branding
// before sign-in; it never includes receipt settings. Every other route takes
// the business from the token, never from the request: any signed-in admin of
// the business can read receipt settings and images, and changing anything
// needs admin.preferences.update.
// ==========================================

// Protected: receipt settings are fetched separately from the rest of the
// settings. Registered before /:businessId so "receipt" is never read as an ID.
router.get(
  "/receipt",
  authenticateJWT,
  requireBusinessContext,
  asyncHandler(getReceiptPreferencesHandler),
);

// Public: no token. The business ID comes from the URL.
router.get(
  "/:businessId",
  validateRequest("params", businessIdParamsSchema),
  asyncHandler(getBusinessPreferencesHandler),
);

router.patch(
  "/",
  authenticateJWT,
  requireBusinessContext,
  canUpdatePreferences,
  validateRequest("body", updateBusinessPreferencesSchema),
  asyncHandler(updateBusinessPreferencesHandler),
);

router.post(
  "/reset",
  authenticateJWT,
  requireBusinessContext,
  canUpdatePreferences,
  asyncHandler(resetBusinessPreferencesHandler),
);

// :kind is logo, receipt-crest or signature. Uploads are multipart/form-data
// with the file in a field named "image".
router.get(
  "/images/:kind",
  authenticateJWT,
  requireBusinessContext,
  validImageKind,
  asyncHandler(getPreferenceImageHandler),
);

router.put(
  "/images/:kind",
  authenticateJWT,
  requireBusinessContext,
  canUpdatePreferences,
  validImageKind,
  preferenceImageUpload,
  asyncHandler(uploadPreferenceImageHandler),
);

router.delete(
  "/images/:kind",
  authenticateJWT,
  requireBusinessContext,
  canUpdatePreferences,
  validImageKind,
  asyncHandler(removePreferenceImageHandler),
);

export default router;
