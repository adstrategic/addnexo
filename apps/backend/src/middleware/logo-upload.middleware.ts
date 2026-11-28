import type { NextFunction, Request, RequestHandler, Response } from "express";

import multer from "multer";

import { EntityValidationError } from "../errors/EntityErrors.js";
import {
  LOGO_ALLOWED_MIME_TYPES,
  LOGO_MAX_BYTES,
} from "../lib/org-branding.utils.js";

const logoMulter = multer({
  fileFilter: (_req, file, cb) => {
    if (
      (LOGO_ALLOWED_MIME_TYPES as readonly string[]).includes(file.mimetype)
    ) {
      cb(null, true);
      return;
    }
    cb(
      new EntityValidationError(
        `Invalid file type. Only PNG and JPEG logos are allowed. Received: ${file.mimetype}`,
      ),
    );
  },
  limits: { fileSize: LOGO_MAX_BYTES, files: 1 },
  storage: multer.memoryStorage(),
});

const singleLogo = logoMulter.single("logo");

/**
 * Parses a multipart body with one `logo` image into `req.file` (memory only).
 * Multer's own errors (oversize, unexpected field) become 400s.
 */
export const uploadLogo: RequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  singleLogo(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      next(
        new EntityValidationError(
          err.code === "LIMIT_FILE_SIZE"
            ? `The logo is too large. The maximum size is ${Math.round(LOGO_MAX_BYTES / 1024)} KB.`
            : `Invalid logo upload: ${err.message}`,
        ),
      );
      return;
    }
    next(err);
  });
};
