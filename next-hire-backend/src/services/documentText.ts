import fs from "fs/promises";
import { extractText as readPdfPages } from "unpdf";
import WordExtractor from "word-extractor";
import type { AskedFile, Material } from "../ai/types";
import { createError, type AppError } from "../utils/appError";
import { logger } from "../utils/logger";
import { readHtml, readRtf } from "./officeText";

/** Tells the person what to do about a file that can't be read. */
const unreadable = (message: string) => createError(message, 422);
const WITH_PASSWORD = "This file is protected with a password. Please upload it without one.";

type Picture = Exclude<AskedFile["type"], "application/pdf">;
type Kind = "pdf" | "word" | "rtf" | "html" | "text" | Picture;

/** Files are known by how they begin. Their names are often wrong: a ".doc" can be any of the first five. */
const kindOf = (buffer: Buffer): Kind | undefined => {
  const start = buffer.subarray(0, 1024).toString("latin1");
  if (start.includes("%PDF-")) return "pdf";
  // A DOCX and a DOC.
  if (start.startsWith("PK\x03\x04") || start.startsWith("\xD0\xCF\x11\xE0")) return "word";
  if (start.startsWith("{\\rtf")) return "rtf";
  if (start.startsWith("\xFF\xD8\xFF")) return "image/jpeg";
  if (start.startsWith("\x89PNG")) return "image/png";
  if (start.startsWith("RIFF") && start.slice(8, 12) === "WEBP") return "image/webp";
  if (buffer.includes(0) && !start.startsWith("\xFF\xFE")) return undefined;
  return /<(!doctype html|html|body)\b/i.test(start) ? "html" : "text";
};

/** Lines stay lines, because a resume is hard to understand without them. */
const readPdf = async (buffer: Buffer): Promise<string[]> =>
  (await readPdfPages(new Uint8Array(buffer), { mergePages: false })).text;

/** The name and the phone number are often in the header, and in designed resumes much is in boxes. */
const readWord = async (buffer: Buffer): Promise<string> => {
  // With a password, a newer file is wrapped in one of the old kind.
  if (buffer.includes(Buffer.from("EncryptedPackage", "utf16le"))) throw unreadable(WITH_PASSWORD);
  const file = await new WordExtractor().extract(buffer);
  return [file.getHeaders({ includeFooters: false }), file.getBody(), file.getTextboxes()].join("\n\n");
};

/** As it is written today, by Notepad's "Unicode", or by an old program. */
export const readPlain = (buffer: Buffer): string => {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder("utf-16le").decode(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
};

/** The programs that read files fail in their own words, which say nothing to the person. */
const orUnreadable = async <Result>(reading: Promise<Result>): Promise<Result> => {
  try {
    return await reading;
  } catch (error) {
    const { name, isOperational } = error as AppError;
    if (isOperational) throw error;
    if (name === "PasswordException") throw unreadable(WITH_PASSWORD);
    logger.warn("A file could not be read", error);
    throw unreadable(
      "This file can't be read, it may be damaged. Please save it again as PDF or DOCX, then upload the new file.",
    );
  }
};

const isPicture = (kind: Kind | undefined): kind is Picture => !!kind?.startsWith("image/");

/** Of a scan, a PDF gives at most what the scanner wrote on it. */
const LETTERS_OF_A_PAGE = 80;
const isScan = (pages: string[]) => pages.join("").replace(/\s/g, "").length < LETTERS_OF_A_PAGE * pages.length;
const MOST_SCANNED_PAGES = 10;
/** What every provider takes for one picture, also once it is written as text, which makes it a third longer. */
const LARGEST_PICTURE = 7 * 1024 * 1024;

const toLookAt = (buffer: Buffer, type: AskedFile["type"], pages = [""]): Material => ({
  text: pages.join("\n\n").trim(),
  file: { type, data: buffer.toString("base64"), pages: pages.length },
});

/** What AI needs to read a file: its text, or for a picture and a scan the file, with the little text that it has. */
export const materialOf = async (buffer: Buffer): Promise<Material> => {
  const kind = kindOf(buffer);
  if (!kind) throw unreadable("This kind of file can't be read. Please upload a PDF, DOC, DOCX, TXT, JPG or PNG file.");
  if (isPicture(kind)) {
    if (buffer.length > LARGEST_PICTURE)
      throw unreadable("Please upload a picture of up to 7 MB, or the document itself.");
    return toLookAt(buffer, kind);
  }
  if (kind === "pdf") {
    const pages = await orUnreadable(readPdf(buffer));
    if (!isScan(pages)) return { text: pages.join("\n\n").trim() };
    if (pages.length <= MOST_SCANNED_PAGES) return toLookAt(buffer, "application/pdf", pages);
    throw unreadable(`This scan has ${pages.length} pages. Please upload one with up to ${MOST_SCANNED_PAGES}.`);
  }
  const readers = {
    word: () => readWord(buffer),
    rtf: async () => readRtf(buffer.toString("latin1")),
    html: async () => readHtml(readPlain(buffer)),
    text: async () => readPlain(buffer),
  };
  const text = (await orUnreadable(readers[kind]())).trim();
  if (!text) throw unreadable("There is no text in this file. Please upload another one.");
  return { text };
};

export const materialOfFile = async (path: string): Promise<Material> => materialOf(await fs.readFile(path));

/** The text of a file, to show it. */
export const textOfFile = async (buffer: Buffer): Promise<string> => {
  const { text } = await materialOf(buffer);
  if (!text) throw unreadable("This is a picture or a scan, so it has no text to show. Open the file instead.");
  return text;
};
