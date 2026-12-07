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
  preferenceImageParamsSchema,
  updateBusinessPreferencesSchema,
} from "../../validations/businessPreferences.schema";

const router = Router();

const canUpdatePreferences = requirePermission("admin.preferences.update");
const validImageKind = validateRequest("params", preferenceImageParamsSchema);

// ==========================================
// Business Preferences (Settings page) Routes
// The business is always taken from the token, never from the request.
// Any signed-in admin of the business can read its settings, so the
// dashboard can apply them on login; changing them needs
// admin.preferences.update.
// ==========================================

router.get(
  "/",
  authenticateJWT,
  requireBusinessContext,
  asyncHandler(getBusinessPreferencesHandler),
);

// Receipt settings are fetched separately from the rest of the settings.
// Like GET /, any signed-in admin of the business can read them.
router.get(
  "/receipt",
  authenticateJWT,
  requireBusinessContext,
  asyncHandler(getReceiptPreferencesHandler),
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
