import { NextFunction, Request, Response } from "express";
import multer from "multer";

import { MAX_IMAGE_BYTES } from "../services/businessPreferences.service";
import { AppError } from "./error.middleware";

/**
 * Reads one image from the multipart "image" field into memory. The size
 * limit is applied while receiving, so an oversized upload is cut off rather
 * than buffered whole. The image type is checked later from the file's bytes.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 },
}).single("image");

const ONE_IMAGE = { status: 400, code: "INVALID_UPLOAD", message: 'Send exactly one image, in the "image" field' };

const MULTER_ERRORS: Record<string, { status: number; code: string; message: string }> = {
  LIMIT_FILE_SIZE: { status: 413, code: "IMAGE_TOO_LARGE", message: "The image must be 1 MB or smaller" },
  LIMIT_UNEXPECTED_FILE: ONE_IMAGE,
  LIMIT_FILE_COUNT: ONE_IMAGE,
  LIMIT_FIELD_COUNT: { status: 400, code: "INVALID_UPLOAD", message: 'Send only the "image" file' },
};

export const preferenceImageUpload = (req: Request, res: Response, next: NextFunction): void => {
  upload(req, res, (error: unknown) => {
    if (!error) return next();
    const known = error instanceof multer.MulterError ? MULTER_ERRORS[error.code] : undefined;
    const { message, status, code } = known ?? {
      status: 400,
      code: "INVALID_UPLOAD",
      message: "The upload could not be read",
    };
    next(new AppError(message, status, code));
  });
};
