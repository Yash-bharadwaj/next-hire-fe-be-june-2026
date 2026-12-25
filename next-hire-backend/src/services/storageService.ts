import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { uploadsRoot } from "../config/uploads";
import { logger } from "../utils/logger";
import { getJwtSecret } from "../utils/jwt";

// STORAGE_PROVIDER=s3 (with DOCUMENTS_BUCKET set) uploads to S3 via the App
// Runner instance role's IAM permissions - no static credentials needed.
// Anything else falls back to local disk storage under uploads/documents/,
// served statically (mirrors the EMAIL_PROVIDER ses/smtp toggle).
const STORAGE_PROVIDER = process.env.STORAGE_PROVIDER || "local";
const DOCUMENTS_BUCKET = process.env.DOCUMENTS_BUCKET;
const AWS_REGION = process.env.AWS_REGION || process.env.SES_REGION || "us-east-1";

const isS3Enabled = STORAGE_PROVIDER === "s3" && !!DOCUMENTS_BUCKET;

const s3Client = isS3Enabled ? new S3Client({ region: AWS_REGION }) : null;

const localDocumentsDir = path.join(uploadsRoot, "documents");
const LINK_LIFETIME_SECONDS = 3600;

export const isExternalUrl = (value: string): boolean => /^https?:\/\//i.test(value);

/**
 * The storage key for a file this app stores, or null for anything else (an
 * outside link, or a path that tries to leave the uploads folder). Older
 * records hold a full S3 URL for our own bucket, which maps back to its key.
 */
export const toStoredKey = (value?: string | null): string | null => {
  if (!value || typeof value !== "string") return null;

  let key = value;
  if (isExternalUrl(value)) {
    try {
      const url = new URL(value);
      if (
        !DOCUMENTS_BUCKET ||
        !url.hostname.startsWith(`${DOCUMENTS_BUCKET}.s3.`) ||
        !url.hostname.endsWith(".amazonaws.com")
      ) {
        return null;
      }
      key = decodeURIComponent(url.pathname).replace(/^\//, "");
    } catch {
      return null;
    }
  }

  const isKnownLocation = key.startsWith("/uploads/") || key.startsWith("documents/") || !key.includes("/");
  const hasUnsafeParts = key.split("/").includes("..") || /[\\\0]/.test(key);
  return isKnownLocation && !hasUnsafeParts ? key : null;
};

const localPathFor = (key: string): string =>
  key.startsWith("/uploads/")
    ? path.join(uploadsRoot, key.slice("/uploads/".length))
    : path.join(localDocumentsDir, path.basename(key));

const signLocalPath = (filePath: string, expires: number): string =>
  crypto.createHmac("sha256", getJwtSecret()).update(`${filePath}:${expires}`).digest("hex");

/** Locally stored documents get an expiring link, like S3's presigned URLs. */
const signedLocalUrl = (key: string): string => {
  const filePath = key.startsWith("/uploads/") ? key : `/uploads/documents/${path.basename(key)}`;
  const expires = Math.floor(Date.now() / 1000) + LINK_LIFETIME_SECONDS;
  return `${encodeURI(filePath)}?expires=${expires}&signature=${signLocalPath(filePath, expires)}`;
};

export const isValidLocalLink = (filePath: string, expires: unknown, signature: unknown): boolean => {
  const expiresAt = Number(expires);
  if (!expiresAt || expiresAt < Date.now() / 1000 || typeof signature !== "string") return false;
  const expected = Buffer.from(signLocalPath(filePath, expiresAt));
  const given = Buffer.from(signature);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
};

if (isS3Enabled) {
  logger.info(`Document storage configured (provider: s3, bucket: ${DOCUMENTS_BUCKET})`);
} else {
  logger.info("Document storage configured (provider: local, uploads/documents)");
}

export interface UploadedDocument {
  /** S3 object key, or local relative path (e.g. "/uploads/documents/xyz.pdf") - stored in the DB. */
  key: string;
  /** Immediately-usable URL: presigned (S3) or static path (local). */
  url: string;
}

/**
 * Move a temp upload (written by multer to a local temp dir) into permanent
 * storage - S3 if configured, otherwise uploads/documents/. Deletes the temp
 * file afterwards.
 */
export async function uploadDocument(
  localFilePath: string,
  fileName: string,
  mimetype: string,
): Promise<UploadedDocument> {
  if (isS3Enabled && s3Client) {
    const key = `documents/${fileName}`;
    const body = await fs.readFile(localFilePath);

    await s3Client.send(
      new PutObjectCommand({
        Bucket: DOCUMENTS_BUCKET,
        Key: key,
        Body: body,
        ContentType: mimetype,
      }),
    );

    await fs.unlink(localFilePath).catch((error) => {
      logger.warn(`Failed to remove temp upload ${localFilePath}`, error);
    });

    return { key, url: await getFileUrl(key) };
  }

  await fs.mkdir(localDocumentsDir, { recursive: true });
  const destPath = path.join(localDocumentsDir, fileName);
  await fs.rename(localFilePath, destPath);

  const key = `/uploads/documents/${fileName}`;
  return { key, url: await getFileUrl(key) };
}

/**
 * Resolve a stored key/path to a URL the frontend can open directly.
 * S3 keys -> presigned GetObject URL. Local paths -> signed, expiring link.
 * Outside links are returned as they are.
 */
export async function getFileUrl(storedKey: string): Promise<string> {
  const key = toStoredKey(storedKey);
  if (!key) return storedKey;
  if (!isS3Enabled || !s3Client || key.startsWith("/uploads/")) {
    return signedLocalUrl(key);
  }

  try {
    const command = new GetObjectCommand({ Bucket: DOCUMENTS_BUCKET, Key: key });
    return await getSignedUrl(s3Client, command, { expiresIn: LINK_LIFETIME_SECONDS });
  } catch (error) {
    logger.error(`Failed to generate presigned URL for ${storedKey}`, error);
    return storedKey;
  }
}

/**
 * Read a previously-uploaded file's full contents into memory, given the
 * key/path stored in the DB. Mirrors getFileUrl's storage-mode branching.
 * Used for server-side document preview (text extraction) - small
 * resumes/JDs only, not meant for large files.
 */
export async function readDocumentBuffer(storedKey: string): Promise<Buffer> {
  const key = toStoredKey(storedKey);
  // Never fetch other addresses: the server can reach internal services that
  // the person asking can't.
  if (!key) throw new Error("Not a stored document");

  if (isS3Enabled && s3Client && !key.startsWith("/uploads/")) {
    const response = await s3Client.send(new GetObjectCommand({ Bucket: DOCUMENTS_BUCKET, Key: key }));
    const chunks: Uint8Array[] = [];
    for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  return fs.readFile(localPathFor(key));
}

/**
 * Best-effort delete of a previously-uploaded file, given the key/path
 * stored in the DB. Mirrors getFileUrl's storage-mode branching.
 */
export async function deleteStoredDocument(storedKey: string): Promise<void> {
  const key = toStoredKey(storedKey);
  if (!key) return;

  if (isS3Enabled && s3Client && !key.startsWith("/uploads/")) {
    try {
      await s3Client.send(new DeleteObjectCommand({ Bucket: DOCUMENTS_BUCKET, Key: key }));
    } catch (error) {
      logger.warn(`Failed to delete S3 object ${storedKey}`, error);
    }
    return;
  }

  await fs.unlink(localPathFor(key)).catch(() => {});
}
