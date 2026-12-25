import type { Response } from "express";
import type { FilledDocument } from "../types";
import { toHtmlDocument, toHtmlEmail } from "./html";
import { fileName, toPdf } from "./pdf";

interface Wish {
  isEmail?: boolean;
  /** "html" or "pdf" */
  format?: unknown;
  /** Another paper than the template says. */
  size?: unknown;
  direction?: unknown;
}

const withPaper = (document: FilledDocument, { size, direction }: Wish): FilledDocument => ({
  ...document,
  paper: {
    size: size === "A4" || size === "Letter" ? size : (document.paper?.size ?? "A4"),
    direction:
      direction === "portrait" || direction === "landscape" ? direction : (document.paper?.direction ?? "portrait"),
  },
});

/** Answers with a finished document as a file, on the paper that was asked for. */
export const sendDocument = async (res: Response, document: FilledDocument, wish: Wish) => {
  const wanted = withPaper(document, wish);
  if (wish.format === "pdf") {
    res.attachment(fileName(document.title, "pdf"));
    res.type("application/pdf").send(await toPdf(wanted));
    return;
  }
  // As a file, so that it never opens as a page of the app itself.
  res.attachment(fileName(document.title, "html"));
  res.type("text/html").send(await (wish.isEmail ? toHtmlEmail(wanted) : toHtmlDocument(wanted)));
};
