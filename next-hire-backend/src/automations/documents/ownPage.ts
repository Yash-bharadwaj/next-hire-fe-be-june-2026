import juice from "juice";
import { parseHTML } from "linkedom";
import mammoth from "mammoth";
import { createError } from "../../middleware/errorHandler";
import { readPlain } from "../../services/documentText";

/*
 * A document that somebody designed elsewhere, such as an offer letter of
 * several pages from a lawyer. It comes as an HTML or Word file and stays as it
 * is, with details such as {{candidate.first_name}} in it. ownPagePdf.ts makes
 * a PDF of it.
 */

/** Of a page with its pictures, which are part of it. */
export const LARGEST_PAGE = 1_000_000;
const DEEPEST = 200;
/** What starts on a new sheet. */
export const NEW_SHEET = "new-sheet";

/** What runs, loads something or asks for something. A document only shows. */
const FORBIDDEN =
  "script,style,link,meta,base,title,iframe,frame,object,embed,applet,form,input,button,select,textarea,video,audio,source,canvas,svg,math,template,noscript";
const KEPT = new Set(["style", "href", "src", "alt", "width", "height", "colspan", "rowspan", "align", "border"]);
const SAFE_LINK = /^(https?:|mailto:|tel:|#)/i;
const OWN_PICTURE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=\s]+$/i;
/** Styles that load something, or that take a part out of the page. */
const BAD_STYLE = /url\(|expression\(|@import|javascript:|^\s*(position|behavior|-moz-binding|z-index)\s*:/i;
const BREAKS = /(?:page-)?break-(before|after)\s*:\s*(?:always|page)/i;

const cleanStyle = (style: string) =>
  style
    .split(";")
    .filter((rule) => rule.trim() && !BAD_STYLE.test(rule))
    .join(";");

/** Counts how deep it goes without reading it as a page, because that is what a very deep one would slow down. */
const isTooDeep = (html: string) => {
  let depth = 0;
  for (const [, closes, name] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)/gi)) {
    if (/^(br|hr|img|meta|link|input|col|area|base|source|p|li|td|tr|th)$/i.test(name)) continue;
    depth = closes ? Math.max(0, depth - 1) : depth + 1;
    if (depth > DEEPEST) return true;
  }
  return false;
};

/** Word and editors put tags in the middle of a detail. It only counts as a whole. */
const joinPlaces = (html: string) =>
  html.replace(/\{(?:<[^<>]*>)*\{(?:[^{}<>]|<[^<>]*>){1,400}\}(?:<[^<>]*>)*\}/g, (place) =>
    place.replace(/<[^<>]*>/g, "").replace(/&nbsp;/g, " "),
  );

export const wholePage = (body: string) => `<!DOCTYPE html><html><head></head><body>${body}</body></html>`;

type Part = Pick<Element, "nextElementSibling" | "parentElement" | "classList">;

/** What comes after an element, also when it is the last one in its paragraph. */
const nextTo = (element: Part, body: unknown): Part | null => {
  for (let one: Part | null = element; one && one !== body; one = one.parentElement) {
    if (one.nextElementSibling) return one.nextElementSibling;
  }
  return null;
};

/** The body of a page with its looks inside it, and nothing that could run or load. */
export const cleanPage = (html: string): string => {
  if (html.length > 3 * LARGEST_PAGE) throw createError("The page is too large. Use smaller pictures.", 413);
  if (isTooDeep(html)) throw createError("This page can't be read. Save it again in a simpler form.", 422);
  const isWhole = /<body[\s>]/i.test(html);
  const { document } = parseHTML(juice(isWhole ? html : wholePage(html), { preserveImportant: false }));
  const body = document.body;
  body.querySelectorAll(FORBIDDEN).forEach((element) => element.remove());
  body.querySelectorAll("*").forEach((element) => {
    const style = element.getAttribute("style") ?? "";
    const breaks = BREAKS.exec(style)?.[1]?.toLowerCase();
    const startsNew = breaks === "before" || element.classList.contains(NEW_SHEET);
    for (const name of element.getAttributeNames()) if (!KEPT.has(name.toLowerCase())) element.removeAttribute(name);
    const kept = cleanStyle(style);
    if (kept) element.setAttribute("style", kept);
    else element.removeAttribute("style");
    if (!SAFE_LINK.test((element.getAttribute("href") ?? "#").trim())) element.removeAttribute("href");
    if (element.tagName === "IMG" && !OWN_PICTURE.test(element.getAttribute("src") ?? "")) return element.remove();
    // Word ends a sheet with an empty line. What comes after it is the new sheet.
    const isMark = element.tagName === "BR" || element.tagName === "HR";
    const first = breaks === "after" || (startsNew && isMark) ? nextTo(element, body) : startsNew && element;
    if (first) first.classList.add(NEW_SHEET);
    if (startsNew && isMark) element.remove();
  });
  // Read once more, because a tag that stood inside a detail leaves its other half behind.
  const page = parseHTML(wholePage(joinPlaces(body.innerHTML))).document.body.innerHTML.trim();
  if (!body.textContent?.trim()) throw createError("There is no text on this page", 422);
  if (page.length > LARGEST_PAGE) throw createError("The page is too large. Use smaller pictures.", 413);
  return page;
};

/** How Word's own looks are kept: it says "centred" where a page needs a style. */
const WORD_STYLES = [
  "p[style-name='In the middle'] => p.middle:fresh",
  "p[style-name='On the right'] => p.right:fresh",
  "p[style-name='On both sides'] => p.both:fresh",
  "p[style-name='Title'] => h1:fresh",
  "u => u",
  `br[type='page'] => hr.${NEW_SHEET}`,
];
const PLACED: Record<string, string> = { center: "In the middle", right: "On the right", both: "On both sides" };
const WORD_LOOK = `<style>
p{margin:0 0 10px}.middle{text-align:center}.right{text-align:right}.both{text-align:justify}
table{width:100%;border-collapse:collapse;margin:0 0 12px}td,th{border:1px solid #b8c4bf;padding:5px 8px;vertical-align:top}
</style>`;

interface Paragraph {
  alignment?: string | null;
  styleName?: string | null;
}

const readWordPage = async (buffer: Buffer) => {
  const place = (paragraph: Paragraph): Paragraph => {
    const name = PLACED[paragraph.alignment ?? ""];
    const isPlain = !paragraph.styleName || /^(normal|body text)/i.test(paragraph.styleName);
    return name && isPlain ? { ...paragraph, styleName: name } : paragraph;
  };
  const { transforms } = mammoth as unknown as {
    transforms: { paragraph: (change: typeof place) => (document: unknown) => unknown };
  };
  const options = { styleMap: WORD_STYLES, transformDocument: transforms.paragraph(place) };
  const { value } = await mammoth.convertToHtml({ buffer }, options);
  return `<html><head>${WORD_LOOK}</head><body>${value}</body></html>`;
};

/** A file as a page, by how it begins. */
export const pageOfFile = async (buffer: Buffer): Promise<string> => {
  const start = buffer.subarray(0, 8).toString("latin1");
  if (start.startsWith("PK\x03\x04")) {
    const html = await readWordPage(buffer).catch(() => {
      throw createError("This Word file can't be read. Save it again as DOCX.", 422);
    });
    return cleanPage(html);
  }
  if (start.startsWith("%PDF-") || start.startsWith("\xD0\xCF\x11\xE0") || buffer.includes(0)) {
    throw createError(
      'Upload an HTML or DOCX file. For a PDF, use "Write with AI" and add the file as a reference.',
      422,
    );
  }
  const text = readPlain(buffer);
  if (!/<[a-z][^>]*>/i.test(text)) throw createError("There is no HTML in this file", 422);
  return cleanPage(text);
};
