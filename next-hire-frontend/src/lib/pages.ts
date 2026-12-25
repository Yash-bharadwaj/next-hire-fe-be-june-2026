import type { FileFormat } from "@/services/templateService";
import { downloadBlob } from "@/utils/csv";

/** A file name that every system accepts. */
const fileName = (title: string, format: FileFormat) =>
  `${
    title
      .replace(/[^\p{L}\p{M}\p{N} ._-]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "Document"
  }.${format}`;

export const downloadPage = (title: string, format: FileFormat, file: Blob) =>
  downloadBlob(fileName(title, format), file);

const FRAME_ID = "page-to-print";

/**
 * Opens the browser's print window for a finished page, without the app around
 * it. The page waits in a hidden frame where scripts don't run.
 */
export const printPage = (title: string, html: string): Promise<void> =>
  new Promise((resolve, reject) => {
    // Some browsers go on before the printing is over, so the last frame stays until the next one.
    document.getElementById(FRAME_ID)?.remove();
    const frame = document.createElement("iframe");
    frame.id = FRAME_ID;
    frame.title = "Page to print";
    frame.setAttribute("sandbox", "allow-same-origin allow-modals");
    frame.setAttribute("aria-hidden", "true");
    // Not `display: none`: some browsers print nothing then.
    frame.style.cssText = "position:fixed;right:100%;bottom:100%;width:800px;height:600px;border:0";
    frame.onload = () => {
      const page = frame.contentWindow;
      if (!page) return reject(new Error("The page couldn't be opened for printing"));
      // The browser names the printed file after the page on top.
      const appTitle = document.title;
      const giveBack = () => (document.title = appTitle);
      page.addEventListener("afterprint", giveBack, { once: true });
      document.title = title;
      page.focus();
      page.print();
      resolve();
    };
    frame.srcdoc = html;
    document.body.append(frame);
  });
