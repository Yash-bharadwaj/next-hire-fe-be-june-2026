import fs from "fs/promises";
import path from "path";
import mammoth from "mammoth";
import { extractText as extractPdfText } from "unpdf";
import { logger } from "../utils/logger";

/** A file that gives no text. The message tells the person what to do about it. */
export class UnreadableFileError extends Error {}

/** Lines stay lines, because a resume is hard to understand without them. */
const readPdf = async (buffer: Buffer): Promise<string> => {
  const { text: pages } = await extractPdfText(new Uint8Array(buffer), { mergePages: false });
  return pages.join("\n\n");
};

const readDocx = async (buffer: Buffer): Promise<string> => (await mammoth.extractRawText({ buffer })).value;

/** The programs that read files fail in their own words, which say nothing to the person. */
const orUnreadable = async (reading: Promise<string>): Promise<string> => {
  try {
    return await reading;
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      throw new UnreadableFileError("This PDF is protected with a password. Please upload it without one.");
    }
    logger.warn("A file could not be read", error);
    throw new UnreadableFileError(
      "This file can't be read, it may be damaged. Please save it again as PDF or DOCX, then upload the new file.",
    );
  }
};

/**
 * Extract plain text from an uploaded résumé/job-description file.
 * Throws UnreadableFileError for other formats, damaged files, and files
 * without text, such as scanned PDFs.
 */
export async function extractText(filePath: string, originalName: string): Promise<string> {
  const buffer = await fs.readFile(filePath);
  return extractTextFromBuffer(buffer, originalName);
}

/**
 * Same extraction as extractText, but from an in-memory buffer rather than a
 * local file path - lets callers that already have the file's bytes (e.g.
 * fetched from S3 for a document preview) skip writing a temp file first.
 */
export async function extractTextFromBuffer(buffer: Buffer, originalName: string): Promise<string> {
  const ext = path.extname(originalName).toLowerCase();
  let text = "";

  if (ext === ".pdf") {
    text = await orUnreadable(readPdf(buffer));
  } else if (ext === ".docx") {
    text = await orUnreadable(readDocx(buffer));
  } else if (ext === ".txt") {
    text = buffer.toString("utf-8");
  } else if (ext === ".doc") {
    throw new UnreadableFileError("Legacy .doc files are not supported. Please upload a PDF, DOCX, or TXT file.");
  } else {
    throw new UnreadableFileError("Unsupported file type. Please upload a PDF, DOCX, or TXT file.");
  }

  const trimmed = text.trim();
  if (!trimmed) {
    throw new UnreadableFileError(
      "No readable text found in this file. If this is a scanned or image-based PDF, please upload a text-based PDF or DOCX instead.",
    );
  }

  return trimmed;
}
