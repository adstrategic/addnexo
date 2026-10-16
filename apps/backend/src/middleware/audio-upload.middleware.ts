import type { NextFunction, Request, RequestHandler, Response } from "express";

import multer from "multer";

import { EntityValidationError } from "../errors/EntityErrors.js";

// A 5-minute webm/opus or AAC recording is a few MB; the client caps duration.
const MAX_AUDIO_SIZE = 10 * 1024 * 1024; // 10MB

const audioMulter = multer({
  fileFilter: (_req, file, cb) => {
    // MediaRecorder reports e.g. "audio/webm;codecs=opus" — compare the base type.
    const base = file.mimetype.split(";")[0]?.trim() ?? "";
    if (base.startsWith("audio/")) {
      cb(null, true);
      return;
    }
    cb(
      new EntityValidationError(
        `Invalid file type. Only audio recordings are allowed. Received: ${file.mimetype}`,
      ),
    );
  },
  limits: { fileSize: MAX_AUDIO_SIZE, files: 1 },
  storage: multer.memoryStorage(),
});

const singleAudio = audioMulter.single("audio");

/**
 * Parses a multipart body with one `audio` file into `req.file` (memory only;
 * nothing touches disk). Multer's own errors (oversize, unexpected field) are
 * mapped to 400s so they don't reach the global handler as 500s.
 */
export const uploadAudio: RequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  singleAudio(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      next(
        new EntityValidationError(
          err.code === "LIMIT_FILE_SIZE"
            ? "The recording is too large. Keep it under 5 minutes."
            : `Invalid audio upload: ${err.message}`,
        ),
      );
      return;
    }
    next(err);
  });
};
