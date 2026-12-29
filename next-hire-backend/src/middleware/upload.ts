import fs from "fs";
import path from "path";
import multer from "multer";
import { RequestHandler } from "express";
import { uploadsRoot } from "../config/uploads";
import { createError } from "./errorHandler";
import { AuthenticatedRequest } from "./auth";

const avatarsDir = path.join(uploadsRoot, "avatars");
const documentsTmpDir = path.join(uploadsRoot, "documents_tmp");

[avatarsDir, documentsTmpDir].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

/**
 * Files are named after what they are, not after the name they came with:
 * a web page sent as a "picture" would otherwise be served as a web page.
 */
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "application/pdf": ".pdf",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/rtf": ".rtf",
  "text/rtf": ".rtf",
  "text/plain": ".txt",
};

const makeStorage = (destination: string) =>
  multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, destination),
    filename: (req, file, cb) => {
      const userId = (req as unknown as AuthenticatedRequest).user?.userId || "anon";
      cb(null, `${userId}-${Date.now()}${EXTENSIONS[file.mimetype] ?? ""}`);
    },
  });

// multer's bundled @types/express differs from the project's, so its
// RequestHandler isn't directly assignable to express.Router methods.
const wrapUpload = (instance: multer.Multer) => ({
  single: (fieldName: string): RequestHandler => instance.single(fieldName) as unknown as RequestHandler,
});

const PICTURES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export const avatarUpload = wrapUpload(
  multer({
    storage: makeStorage(avatarsDir),
    limits: { fileSize: 2 * 1024 * 1024 }, // 2MB
    fileFilter: (_req, file, cb) => {
      if (PICTURES.includes(file.mimetype)) {
        cb(null, true);
      } else {
        cb(createError("Only JPG, PNG, GIF, or WEBP images are allowed", 400));
      }
    },
  }),
);

/** A computer without Word doesn't know what a ".doc" is, and sends it without a type. Then its name has to do. */
const typeOf = ({ mimetype, originalname }: { mimetype: string; originalname: string }) => {
  if (mimetype in EXTENSIONS) return mimetype;
  const ending = path.extname(originalname).toLowerCase().replace(".jpeg", ".jpg");
  return Object.keys(EXTENSIONS).find((type) => EXTENSIONS[type] === ending);
};

/** Resumes, job descriptions and whatever else is kept with a record. */
export const documentUpload = wrapUpload(
  multer({
    storage: makeStorage(documentsTmpDir),
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
    fileFilter: (_req, file, cb) => {
      const type = typeOf(file);
      if (!type) {
        cb(createError("Only PDF, DOC, DOCX, RTF, TXT, or image files are allowed", 400));
        return;
      }
      file.mimetype = type;
      cb(null, true);
    },
  }),
);
