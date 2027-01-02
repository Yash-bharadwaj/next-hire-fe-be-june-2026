// `npm run dev` only reads the types that a file asks for.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../types/pdfmake.d.ts" />
import htmlToPdfmake from "html-to-pdfmake";
import { parseHTML } from "linkedom";
import pdfmake from "pdfmake";
import type { Paper } from "../types";
import { FONTS, fontOf, inPieces, LATIN, MARGIN, SCRIPTS } from "./pdf";
import { NEW_SHEET, wholePage } from "./ownPage";

const filesFor = (script: string) => {
  const [normal, bold] = [fontOf(script), fontOf(script, "Bold")];
  return { normal, bold, italics: normal, bolditalics: bold };
};
pdfmake.addFonts(Object.fromEntries([LATIN, ...SCRIPTS].map((script) => [script, filesFor(script)])));
// All that a page shows is in it. It can't make the server open an address or a file.
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((path) => path.startsWith(FONTS));

type Cell = ReturnType<typeof parseHTML>["document"]["body"];

const widthOf = (element: Cell) =>
  /(?:^|;)\s*width\s*:\s*([^;]+)/i.exec(element.getAttribute("style") ?? "")?.[1]?.trim();
const shareOf = (width: string | null | undefined) => /^([\d.]+)%$/.exec(width ?? "")?.[1];
const hasBorder = (element: Cell) =>
  /(?:^|;)\s*border[^:]*:(?!\s*(?:none|0))/i.test(element.getAttribute("style") ?? "");

/** Browsers add what people leave out of a table, and share out its width. The PDF has to be told both. */
const prepareTables = (body: Cell) => {
  const { ownerDocument } = body;
  body.querySelectorAll("table").forEach((table) => {
    const loose = [...table.children].filter(({ tagName }) => tagName === "TR");
    if (loose.length) {
      const part = ownerDocument.createElement("tbody");
      loose[0].before(part);
      part.append(...loose);
    }
    const rows = [...table.querySelectorAll("tr")].filter((row) => row.closest("table") === table);
    const cellsOf = (row: (typeof rows)[number]) =>
      [...row.children].filter(({ tagName }) => tagName === "TD" || tagName === "TH") as unknown as Cell[];
    const spanOf = (cell: Cell) => Math.max(1, Number(cell.getAttribute("colspan")) || 1);
    const columns = Math.max(0, ...rows.map((row) => cellsOf(row).reduce((sum, cell) => sum + spanOf(cell), 0)));
    if (!columns) {
      table.remove();
      return;
    }
    const isWide = !!shareOf(widthOf(table as unknown as Cell) ?? table.getAttribute("width"));
    const whole = rows.map(cellsOf).find((cells) => cells.length === columns) ?? [];
    const widths = Array.from({ length: columns }, (_, index) => {
      const share = whole[index] && shareOf(widthOf(whole[index]) ?? whole[index].getAttribute("width"));
      return share ? `${share}%` : isWide ? "*" : "auto";
    });
    const isRuled = !!Number(table.getAttribute("border")) || rows.some((row) => cellsOf(row).some(hasBorder));
    const look = { widths, ...(!isRuled && { layout: "noBorders" }) };
    table.setAttribute("data-pdfmake", JSON.stringify(look));
  });
};

const SHEET = JSON.stringify({ pageBreak: "before", fontSize: 1, text: " " });

/** A colour behind a block goes from side to side, which only a table does in a PDF. A new sheet is a mark before what it starts with. */
const prepareBlocks = (body: Cell) => {
  const { ownerDocument } = body;
  body.querySelectorAll(`.${NEW_SHEET}`).forEach((element) => {
    const mark = ownerDocument.createElement("div");
    mark.setAttribute("data-pdfmake", SHEET);
    mark.textContent = ".";
    element.before(mark);
  });
  body.querySelectorAll("div,p,h1,h2,h3,h4").forEach((element) => {
    const style = element.getAttribute("style") ?? "";
    const colour = /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i.exec(style)?.[1].trim();
    if (!colour || /^(transparent|none|inherit|initial|unset)/i.test(colour) || element.querySelector("table")) return;
    const table = ownerDocument.createElement("table");
    table.setAttribute("style", "width:100%");
    table.innerHTML = "<tbody><tr><td></td></tr></tbody>";
    element.before(table);
    const cell = table.querySelector("td")!;
    cell.setAttribute("style", style.replace(/background\s*:/i, "background-color:"));
    element.setAttribute("style", style.replace(/(^|;)\s*(background|padding|border)[^:;]*:[^;]*/gi, ""));
    cell.append(element);
  });
};

/** Gives letters of another script the font that has them. */
const withFonts = (node: unknown): unknown => {
  if (Array.isArray(node)) return node.map(withFonts);
  if (typeof node !== "object" || node === null) return node;
  const changed = Object.fromEntries(
    Object.entries(node).map(([key, value]) => [
      key,
      ["text", "stack", "ul", "ol", "body", "table", "columns"].includes(key) ? withFonts(value) : value,
    ]),
  );
  if (typeof changed.text !== "string") return changed;
  const pieces = inPieces(changed.text);
  if (pieces.every(({ script }) => script === LATIN)) return changed;
  return { ...changed, text: pieces.map(({ text, script }) => ({ text, font: script })) };
};

/** A finished page of somebody's own design on paper, with the number of each sheet when there are several. */
export const pageToPdf = async (page: string, title: string, { size, direction }: Paper): Promise<Buffer> => {
  const { document, window } = parseHTML(wholePage(page));
  prepareBlocks(document.body);
  prepareTables(document.body);
  const content = htmlToPdfmake(wholePage(document.body.innerHTML), {
    window,
    ignoreStyles: ["font-family", "width", "height"],
    defaultStyles: { h1: { fontSize: 20 }, h2: { fontSize: 16 }, h3: { fontSize: 13 }, a: { color: "#2f6f56" } },
  });
  const pdf = pdfmake.createPdf({
    content: withFonts(content),
    defaultStyle: { font: LATIN, fontSize: 11, lineHeight: 1.15, color: "#1c2a25" },
    info: { title },
    pageSize: size === "Letter" ? "LETTER" : "A4",
    pageOrientation: direction,
    pageMargins: MARGIN,
    footer: (sheet: number, count: number) =>
      count > 1 && { text: `${sheet} / ${count}`, alignment: "right", fontSize: 8, margin: [0, 16, MARGIN, 0] },
  });
  return Buffer.from(await pdf.getBuffer());
};
