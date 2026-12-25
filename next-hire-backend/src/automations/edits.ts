import type { ActionRequest } from "./types";
import { createError } from "../middleware/errorHandler";
import { toPlainText } from "./documents/text";

const LONGEST_SUBJECT = 200;
const LONGEST_TEXT = 10_000;

const textFrom = (value: unknown, what: string, longest: number): string => {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw createError(`${what} can't be empty`, 400);
  if (text.length > longest) throw createError(`${what} is longer than ${longest} characters`, 400);
  return text;
};

/**
 * A prepared email with the words its owner changed before approving it. `texts` holds the new
 * text of each part by its place; everything else in the email, such as a table, stays as it is.
 */
export const editedEmail = (request: ActionRequest | null, title: unknown, texts: unknown): ActionRequest => {
  if (!request || !("title" in request)) throw createError("There is no email to change", 400);
  const changed = new Map(Object.entries(texts && typeof texts === "object" ? texts : {}));
  const subject = textFrom(title, "The subject", LONGEST_SUBJECT).replace(/\s+/g, " ");
  const { document } = request;
  if (!document) return { ...request, title: subject, text: textFrom(changed.get("0"), "The text", LONGEST_TEXT) };

  const blocks = document.blocks.map((block, place) => {
    const isChanged = changed.has(String(place)) && (block.type === "text" || block.type === "heading");
    return isChanged
      ? { ...block, text: textFrom(changed.get(String(place)), "A part of the email", LONGEST_TEXT) }
      : block;
  });
  return { ...request, title: subject, text: toPlainText(blocks), document: { ...document, title: subject, blocks } };
};
