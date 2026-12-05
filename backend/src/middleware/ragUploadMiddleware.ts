import fs from "fs";
import path from "path";
import multer from "multer";
import type { NextFunction, Request, Response } from "express";

const UPLOAD_DIR = path.resolve(process.cwd(), "uploads/rag");
const MAX_DOC_BYTES = 15 * 1024 * 1024; // 15 MB

const ALLOWED_EXTENSIONS = new Set([".pdf", ".docx", ".txt"]);
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "application/octet-stream",
]);

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : "";
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}${safeExt}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_DOC_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error("Only PDF, DOCX, and TXT files are allowed."));
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error("Unsupported document MIME type."));
      return;
    }
    cb(null, true);
  },
});

export function ragDocumentUploadMiddleware(
  fieldName = "file",
  required = false,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    upload.single(fieldName)(req, res, (err: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
          res.status(400).json({
            success: false,
            message: "Document file exceeds the 15 MB size limit.",
          });
          return;
        }
        res.status(400).json({
          success: false,
          message:
            err instanceof Error ? err.message : "Failed to upload document.",
        });
        return;
      }

      const reqWithFile = req as Request & { file?: multer.MulterFile };
      if (required && !reqWithFile.file) {
        res.status(400).json({
          success: false,
          message: "Please upload a PDF, DOCX, or TXT file.",
        });
        return;
      }

      next();
    });
  };
}
