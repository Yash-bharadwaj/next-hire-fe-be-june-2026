import { appUrl } from "../../utils/appUrl";
import type { FilledBlock, FilledDocument, Paper } from "../types";
import { drawCode, findLogo, inPage, type PictureSource } from "./pictures";

const SIGNS: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => SIGNS[sign]);

/** A very long word, such as a web address, can break in the middle. Otherwise it pushes the page off its paper. */
const toBreakable = (text: string) =>
  text
    .split(/(\S{24})(?=[^\s\p{M}])/u)
    .filter(Boolean)
    .map(escape)
    .join("<wbr>");

/** Text as people wrote it: line breaks stay, and web addresses can be opened. */
const toHtmlText = (text: string) =>
  text
    .split(/(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)])/)
    .map((part, index) =>
      index % 2 ? `<a href="${escape(part)}" style="color:#2f6f56">${toBreakable(part)}</a>` : toBreakable(part),
    )
    .join("")
    .replace(/\r?\n/g, "<br>");

const LINE = "1px solid #d9e2de";
/** The green of the app, dark enough for white words on it. */
const BRAND = "#457a65";
const CELL = `padding:8px 12px 8px 0;border-bottom:${LINE};text-align:left;vertical-align:top`;

const toHtmlLogo = async (id: string | undefined, sourceOf: PictureSource) => {
  const logo = await findLogo(id);
  if (!logo) return "";
  return `<div style="margin:0 0 20px"><img src="${sourceOf(logo)}" width="${logo.width}" height="${logo.height}" alt="Logo" style="display:block"></div>`;
};

const toHtmlBlock = async (block: FilledBlock, sourceOf: PictureSource): Promise<string> => {
  switch (block.type) {
    case "heading":
      return `<h2 style="font-size:18px;line-height:1.35;margin:24px 0 8px">${toHtmlText(block.text)}</h2>`;
    case "text":
      return `<p style="margin:0 0 16px">${toHtmlText(block.text)}</p>`;
    case "line":
      return `<hr style="border:0;border-top:${LINE};margin:24px 0">`;
    case "details":
      return `<table role="presentation" style="border-collapse:collapse;width:100%;margin:0 0 16px">${block.rows
        .map(
          ({ label, text }) =>
            `<tr class="row"><td style="${CELL};width:35%;color:#5b6b65">${toBreakable(label)}</td><td style="${CELL}">${toHtmlText(text)}</td></tr>`,
        )
        .join("")}</table>`;
    case "button":
      // A cell with a colour, because Outlook leaves the padding of a link out.
      return `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:8px 0 16px"><tr><td bgcolor="${BRAND}" style="background:${BRAND};border-radius:8px"><a href="${escape(block.url)}" style="display:inline-block;padding:12px 28px;color:#ffffff;font-weight:600;text-decoration:none">${escape(block.label)}</a></td></tr></table>
<p style="margin:0 0 16px;font-size:13px;color:#5b6b65">If the button doesn't work, open this address: ${toHtmlText(block.url)}</p>`;
    case "bullets":
      return `<ul style="margin:0 0 16px;padding-left:24px">${block.items.map((item) => `<li>${toBreakable(item)}</li>`).join("")}</ul>`;
    case "table":
      return `<table style="border-collapse:collapse;width:100%;margin:0 0 16px"><thead><tr>${block.columns
        .map((column) => `<th style="${CELL};color:#5b6b65;font-weight:600">${escape(column)}</th>`)
        .join("")}</tr></thead><tbody>${block.rows
        .map(
          (row) =>
            `<tr class="row">${row.map((cell) => `<td style="${CELL}">${toBreakable(cell)}</td>`).join("")}</tr>`,
        )
        .join("")}</tbody></table>`;
    case "code": {
      if (!block.text) return "";
      const label = block.label ? `<div style="font-size:13px;color:#5b6b65">${escape(block.label)}</div>` : "";
      const image = `<img src="${sourceOf(await drawCode(block.text))}" width="150" height="150" alt="${escape(block.label || block.text)}">`;
      return `<div style="margin:0 0 16px">${image}${label}</div>`;
    }
  }
};

const FONT =
  "font-family:'Noto Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#1c2a25";
const PLAIN_PAPER: Paper = { size: "A4", direction: "portrait" };

const page = (title: string, style: string, body: string, background = "#fff") =>
  `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title>${style}</head>
<body style="margin:0;background:${background};${FONT}">${body}</body></html>`;

const blocksOf = async (blocks: FilledBlock[], sourceOf: PictureSource) =>
  (await Promise.all(blocks.map((block) => toHtmlBlock(block, sourceOf)))).join("\n");

/**
 * Browsers print the date and the web address in the margins of a sheet, unless
 * it has none. So there the margins are part of the page, above and below the
 * table on every sheet. Safari, the only one with Apple's fonts by name, may not repeat them.
 */
const PRINT = (paper: Paper) => `<style>
@page{size:${paper.size} ${paper.direction};margin:18mm}
.sheet,.sheet>*>tr>td{border-collapse:collapse;width:100%;padding:0;vertical-align:top}
.edge{display:none}
.new-sheet{break-before:page}
@media print{main{padding:0!important;max-width:none!important}tr.row,img,h2{break-inside:avoid}h2{break-after:avoid}}
@supports not (font:-apple-system-body){
@page{margin:0}
@media print{main{padding:0 18mm!important}.edge{display:block;height:18mm}}
}
</style>`;

const EDGE = `<div class="edge"></div>`;

/**
 * A document as a page of its own, which prints on the paper it was made for.
 * It sits in a table because browsers repeat the foot of a table on every sheet.
 */
export const toHtmlDocument = async ({
  title,
  header,
  footer,
  blocks,
  logo,
  page: ownPage,
  paper = PLAIN_PAPER,
}: FilledDocument) =>
  page(
    title,
    PRINT(paper),
    `<main style="max-width:${paper.direction === "portrait" ? 720 : 1000}px;margin:0 auto;padding:40px 32px;box-sizing:border-box">
<table role="presentation" class="sheet"><thead><tr><td>${EDGE}</td></tr></thead><tbody><tr><td>
${
  ownPage ??
  `${await toHtmlLogo(logo, inPage)}
${header ? `<header style="color:#5b6b65;font-size:13px;border-bottom:${LINE};padding-bottom:16px;margin-bottom:24px">${toHtmlText(header)}</header>` : ""}
<h1 style="font-size:24px;line-height:1.3;margin:0 0 20px">${toHtmlText(title)}</h1>
${await blocksOf(blocks, inPage)}`
}
</td></tr></tbody>
<tfoot><tr><td>${footer ? `<footer style="color:#5b6b65;font-size:12px;border-top:${LINE};padding-top:12px;margin-top:16px">${toHtmlText(footer)}</footer>` : ""}${EDGE}</td></tr></tfoot>
</table>
</main>`,
  );

export interface StopLink {
  text: string;
  url: string;
}

const WEBSITE = "https://thenexthire.ai";
/** Loaded from the app, like the pictures of other companies' emails. Its name stands there until someone allows pictures. */
const brandLogo = () => process.env.EMAIL_LOGO_URL || `${appUrl()}/logo.png`;

const toEmailLogo = async (logo: string | undefined, sourceOf: PictureSource) =>
  (await toHtmlLogo(logo, sourceOf)) ||
  `<img src="${escape(brandLogo())}" width="150" height="40" alt="The Next Hire" style="display:block;border:0;font-size:20px;font-weight:700;color:${BRAND}">`;

export interface EmailLook {
  sourceOf?: PictureSource;
  stop?: StopLink;
  /** For a letter that a person wrote, which starts with its greeting. */
  isLetter?: boolean;
}

/** An email with the logo above it and who it comes from below. In tables, because Outlook knows no other layout. */
export const toHtmlEmail = async (
  { title, blocks, logo }: FilledDocument,
  { sourceOf = inPage, stop, isLetter }: EmailLook = {},
) =>
  page(
    title,
    "",
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f6f5"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#ffffff;border:${LINE};border-radius:12px;text-align:left">
<tr><td style="padding:24px 32px 20px;border-bottom:3px solid ${BRAND}">${await toEmailLogo(logo, sourceOf)}</td></tr>
<tr><td style="padding:28px 32px 16px;${FONT}">
${isLetter ? "" : `<h1 style="font-size:22px;line-height:1.35;margin:0 0 20px;color:#14211c">${toHtmlText(title)}</h1>`}
${await blocksOf(blocks, sourceOf)}
</td></tr>
</table>
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px"><tr><td align="center" style="padding:20px 32px;${FONT};font-size:12px;color:#5b6b65">
${stop ? `<p style="margin:0 0 8px">${escape(stop.text)} <a href="${escape(stop.url)}" style="color:#5b6b65">Stop these emails</a></p>` : ""}
<p style="margin:0">Sent with <a href="${WEBSITE}" style="color:#5b6b65">The Next Hire</a></p>
</td></tr></table>
</td></tr></table>`,
    "#f3f6f5",
  );
