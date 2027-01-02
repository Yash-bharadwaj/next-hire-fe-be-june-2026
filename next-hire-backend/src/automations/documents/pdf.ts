import path from "node:path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import type { FilledBlock, FilledDocument, Paper } from "../types";
import { findLogo } from "./pictures";

/**
 * Noto Sans, because the fonts that every PDF reader has lack the rupee sign and
 * most accents. Each Indian script has a font of its own, which has Latin too.
 */
export const FONTS = path.join(process.cwd(), "assets", "fonts");
export const SCRIPTS = [
  "Devanagari",
  "Bengali",
  "Gujarati",
  "Gurmukhi",
  "Kannada",
  "Malayalam",
  "Oriya",
  "Tamil",
  "Telugu",
] as const;
const IN_SCRIPT = SCRIPTS.map((script) => [script, new RegExp(`\\p{Script=${script}}`, "u")] as const);

export const LATIN = "Latin";
const scriptOf = (letter: string) => IN_SCRIPT.find(([, letters]) => letters.test(letter))?.[0];

/** The text in pieces that each need one font. Signs and spaces stay with the letters before them. */
export const inPieces = (text: string): { script: string; text: string }[] => {
  const pieces: { script: string; text: string }[] = [];
  for (const letter of text) {
    const last = pieces[pieces.length - 1];
    const isLetter = /[\p{L}\p{M}\p{N}]/u.test(letter);
    const script = scriptOf(letter) ?? (isLetter || !last ? LATIN : last.script);
    if (last?.script === script) last.text += letter;
    else pieces.push({ script, text: letter });
  }
  return pieces;
};

export const fontOf = (script: string, weight: "Regular" | "Bold" = "Regular") =>
  path.join(FONTS, script === LATIN ? `NotoSans-${weight}.ttf` : `NotoSans${script}-Regular.ttf`);

const DARK = "#1c2a25";
const SOFT = "#5b6b65";
const LINE = "#d9e2de";
export const MARGIN = 51; // 18 mm
const CODE_SIZE = 110;

type Pdf = PDFKit.PDFDocument;

const leftOn = (pdf: Pdf) => pdf.page.height - pdf.page.margins.bottom - pdf.y;
const widthOf = (pdf: Pdf) => pdf.page.width - pdf.page.margins.left - pdf.page.margins.right;

const drawLine = (pdf: Pdf, y: number) =>
  pdf
    .moveTo(MARGIN, y)
    .lineTo(MARGIN + widthOf(pdf), y)
    .lineWidth(0.7)
    .stroke(LINE);

interface Style {
  size: number;
  color: string;
  weight?: "Regular" | "Bold";
  width?: number;
}

const LINE_GAP = 3;

/** How far the letters of the current font reach above the line they stand on, for a size of 1000. */
const ascentOf = (pdf: Pdf) => (pdf as unknown as { _font: { ascender: number } })._font.ascender;

/** Writes a text at the current place, or at the one given, in as many fonts as its letters need. */
const write = (pdf: Pdf, text: string, { size, color, weight, width }: Style, at?: { x: number; y: number }) => {
  pdf.fontSize(size).fillColor(color);
  if (at) [pdf.x, pdf.y] = [at.x, at.y];
  const left = pdf.x;
  for (const line of text.split(/\r?\n/)) {
    const pieces = inPieces(line || " ");
    let ascent: number | undefined;
    pieces.forEach((piece, index) => {
      pdf.font(fontOf(piece.script, weight));
      ascent ??= ascentOf(pdf);
      pdf.text(piece.text, {
        width,
        lineGap: LINE_GAP,
        continued: index < pieces.length - 1,
        // So that letters of different fonts stand on the same line.
        baseline: (-ascent * size) / 1000,
      });
    });
    pdf.x = left;
  }
};

/** How high a text gets. For several fonts the highest of them, with a line to spare. */
const heightOf = (pdf: Pdf, text: string, { size, width }: Style) => {
  const scripts = [...new Set(inPieces(text || " ").map(({ script }) => script))];
  const heights = scripts.map((script) =>
    pdf
      .font(fontOf(script))
      .fontSize(size)
      .heightOfString(text || " ", { width, lineGap: LINE_GAP }),
  );
  return Math.max(...heights) + (scripts.length > 1 ? size * 1.5 : 0);
};

/**
 * Rows with a line under each. A row that doesn't fit goes to the next page
 * whole, where the names of the columns, if there are any, come first again.
 */
const drawRows = (pdf: Pdf, rows: string[][], widths: number[], names?: string[]) => {
  const gap = 10;
  const inner = widths.map((width) => width * widthOf(pdf) - gap);
  const drawRow = (row: string[], isSoft: (column: number) => boolean) => {
    const top = pdf.y + 5;
    let left = MARGIN;
    let bottom = top;
    row.forEach((cell, column) => {
      write(pdf, cell, { size: 10, color: isSoft(column) ? SOFT : DARK, width: inner[column] }, { x: left, y: top });
      bottom = Math.max(bottom, pdf.y);
      left += inner[column] + gap;
    });
    pdf.y = bottom + 3;
    drawLine(pdf, pdf.y);
  };
  const drawNames = () => names && drawRow(names, () => true);

  if (leftOn(pdf) < 60) pdf.addPage();
  drawNames();
  for (const row of rows) {
    const height = Math.max(
      ...row.map((cell, column) => heightOf(pdf, cell, { size: 10, color: DARK, width: inner[column] })),
    );
    if (height + 12 > leftOn(pdf)) {
      pdf.addPage();
      drawNames();
    }
    drawRow(row, (column) => !names && column === 0);
  }
  pdf.x = MARGIN;
  pdf.y += 14;
};

/** Columns as wide as what is in them asks for, but none takes more than half of the page. */
const columnWidths = (pdf: Pdf, rows: string[][]) => {
  const widthOfCell = (cell: string) =>
    pdf
      .font(fontOf(inPieces(cell || " ")[0].script))
      .fontSize(10)
      .widthOfString(cell);
  const wanted = rows[0].map((_, column) =>
    Math.min(Math.max(...rows.map((row) => widthOfCell(row[column]))) + 12, widthOf(pdf) / 2),
  );
  const total = wanted.reduce((sum, width) => sum + width, 0);
  return wanted.map((width) => width / total);
};

const drawBlock = async (pdf: Pdf, block: FilledBlock) => {
  const body = { size: 11, color: DARK };
  switch (block.type) {
    case "heading":
      // A heading at the very bottom would lose what it belongs to.
      if (leftOn(pdf) < 90) pdf.addPage();
      pdf.y += 6;
      write(pdf, block.text, { size: 13, color: DARK, weight: "Bold" });
      pdf.y += 5;
      return;
    case "text":
      if (block.text) write(pdf, block.text, body);
      pdf.y += 10;
      return;
    case "line":
      if (leftOn(pdf) < 30) pdf.addPage();
      drawLine(pdf, pdf.y + 4);
      pdf.y += 18;
      return;
    case "details":
      drawRows(
        pdf,
        block.rows.map(({ label, text }) => [label, text]),
        [0.35, 0.65],
      );
      return;
    case "bullets":
      block.items.forEach((item) => write(pdf, `•  ${item}`, body));
      pdf.y += 10;
      return;
    case "table":
      drawRows(pdf, block.rows, columnWidths(pdf, [block.columns, ...block.rows]), block.columns);
      return;
    case "code": {
      if (!block.text) return;
      if (leftOn(pdf) < CODE_SIZE + 30) pdf.addPage();
      const top = pdf.y;
      pdf.image(await QRCode.toBuffer(block.text, { margin: 1, width: 440 }), MARGIN, top, { width: CODE_SIZE });
      pdf.x = MARGIN;
      pdf.y = top + CODE_SIZE + 4;
      if (block.label) write(pdf, block.label, { size: 9, color: SOFT });
      pdf.y += 10;
    }
  }
};

const SMALL: Style = { size: 9, color: SOFT };

/** Writes the footer and the page number on every page, once it is known how many there are. */
const finishPages = (pdf: Pdf, footer: string | undefined) => {
  const { count } = pdf.bufferedPageRange();
  const width = widthOf(pdf);
  for (let index = 0; index < count; index++) {
    pdf.switchToPage(index);
    const top = pdf.page.height - pdf.page.margins.bottom;
    // Below the margin, where text would otherwise start a new page.
    pdf.page.margins.bottom = 0;
    if (footer) {
      drawLine(pdf, top + 8);
      write(pdf, footer, { ...SMALL, width: width - 50 }, { x: MARGIN, y: top + 14 });
    }
    if (count > 1) {
      pdf.font(fontOf(LATIN)).fontSize(8).fillColor(SOFT);
      const label = `${index + 1} / ${count}`;
      pdf.text(label, MARGIN + width - pdf.widthOfString(label), pdf.page.height - 32, { lineBreak: false });
    }
  }
};

export const toPdf = async (document: FilledDocument): Promise<Buffer> => {
  const paper: Paper = document.paper ?? { size: "A4", direction: "portrait" };
  if (document.page) {
    // Loaded only when somebody needs it, because few do.
    const { pageToPdf } = await import("./ownPagePdf");
    return pageToPdf(document.page, document.title, paper);
  }
  const pdf = new PDFDocument({
    size: paper.size === "Letter" ? "LETTER" : "A4",
    layout: paper.direction,
    margin: MARGIN,
    bufferPages: true,
    autoFirstPage: false,
    info: { Title: document.title },
  });
  const parts: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    pdf.on("data", (part: Buffer) => parts.push(part));
    pdf.on("end", () => resolve(Buffer.concat(parts)));
    pdf.on("error", reject);
  });

  pdf.addPage();
  if (document.footer) {
    // Every page keeps room for it.
    const height = heightOf(pdf, document.footer, { ...SMALL, width: widthOf(pdf) - 50 });
    const bottom = MARGIN + Math.min(height, pdf.page.height / 4) + 14;
    pdf.page.margins.bottom = bottom;
    pdf.on("pageAdded", () => (pdf.page.margins.bottom = bottom));
  }
  const logo = await findLogo(document.logo);
  if (logo) {
    pdf.image(logo.content, MARGIN, pdf.y, { width: logo.width, height: logo.height });
    pdf.x = MARGIN;
    pdf.y = MARGIN + logo.height + 16;
  }
  if (document.header) {
    write(pdf, document.header, SMALL);
    drawLine(pdf, pdf.y + 8);
    pdf.y += 26;
  }
  write(pdf, document.title, { size: 18, color: DARK, weight: "Bold" });
  pdf.y += 10;
  for (const block of document.blocks) await drawBlock(pdf, block);
  finishPages(pdf, document.footer);
  pdf.end();
  return finished;
};

/** "Offer letter: Asha Rao" as the name of a file. */
export const fileName = (title: string, ending: string) =>
  `${
    title
      .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "Document"
  }.${ending}`;
