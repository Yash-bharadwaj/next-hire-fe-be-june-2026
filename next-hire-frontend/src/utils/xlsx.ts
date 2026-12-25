import { strToU8, zipSync } from "fflate";

type CellValue = string | number | boolean | Date | null | undefined;

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const SPREADSHEET_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELATIONSHIPS_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE_NS = "http://schemas.openxmlformats.org/package/2006";
const MAX_COLUMN_WIDTH = 50;

const escapeXml = (text: string) =>
  text
    // Control characters aren't allowed in XML and make Excel reject the file.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Excel allows 31 characters in a sheet name, and none of []:*?/\ */
const toSheetName = (name: string) => name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Sheet1";

const toCell = (value: CellValue, bold: boolean) => {
  const style = bold ? ' s="1"' : "";
  if (value === null || value === undefined || value === "") return `<c${style}/>`;
  if (typeof value === "number" && Number.isFinite(value)) return `<c${style}><v>${value}</v></c>`;
  if (typeof value === "boolean") return `<c${style} t="b"><v>${value ? 1 : 0}</v></c>`;
  const text = value instanceof Date ? value.toISOString() : String(value);
  return `<c${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
};

/** Builds a one-sheet Excel file with a bold header row. */
export const buildXlsx = (sheetName: string, header: string[], rows: CellValue[][]): Uint8Array => {
  const widths = header.map((title, column) =>
    rows.reduce((widest, row) => Math.max(widest, String(row[column] ?? "").length), title.length),
  );
  const cols = widths
    .map((width, i) => {
      const fitted = Math.min(width + 2, MAX_COLUMN_WIDTH);
      return `<col min="${i + 1}" max="${i + 1}" width="${fitted}" customWidth="1"/>`;
    })
    .join("");
  const toRow = (cells: CellValue[], bold = false) => `<row>${cells.map((cell) => toCell(cell, bold)).join("")}</row>`;

  const files: Record<string, string> = {
    "[Content_Types].xml":
      `<Types xmlns="${PACKAGE_NS}/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      "</Types>",
    "_rels/.rels":
      `<Relationships xmlns="${PACKAGE_NS}/relationships">` +
      `<Relationship Id="rId1" Type="${RELATIONSHIPS_NS}/officeDocument" Target="xl/workbook.xml"/>` +
      "</Relationships>",
    "xl/workbook.xml":
      `<workbook xmlns="${SPREADSHEET_NS}" xmlns:r="${RELATIONSHIPS_NS}">` +
      `<sheets><sheet name="${escapeXml(toSheetName(sheetName))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels":
      `<Relationships xmlns="${PACKAGE_NS}/relationships">` +
      `<Relationship Id="rId1" Type="${RELATIONSHIPS_NS}/worksheet" Target="worksheets/sheet1.xml"/>` +
      `<Relationship Id="rId2" Type="${RELATIONSHIPS_NS}/styles" Target="styles.xml"/>` +
      "</Relationships>",
    "xl/styles.xml":
      `<styleSheet xmlns="${SPREADSHEET_NS}">` +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    "xl/worksheets/sheet1.xml":
      `<worksheet xmlns="${SPREADSHEET_NS}">${cols && `<cols>${cols}</cols>`}` +
      `<sheetData>${toRow(header, true)}${rows.map((row) => toRow(row)).join("")}</sheetData></worksheet>`,
  };

  return zipSync(Object.fromEntries(Object.entries(files).map(([path, xml]) => [path, strToU8(XML_HEADER + xml)])));
};
