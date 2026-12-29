import { downloadBlob, type CsvColumn } from "./csv";

// The PDF and Excel tools are large, so they are only downloaded when someone exports.
const loadPdfTools = async () => {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  return { jsPDF, autoTable };
};

export const downloadPdf = async <T>(
  filename: string,
  title: string,
  rows: T[],
  columns: CsvColumn<T>[],
  about?: string,
) => {
  const { jsPDF, autoTable } = await loadPdfTools();
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(14);
  doc.text(title, 14, 15);
  if (about) {
    doc.setFontSize(9);
    doc.setTextColor(120);
    doc.text(about, 14, 21);
  }
  autoTable(doc, {
    startY: about ? 26 : 20,
    head: [columns.map((col) => col.header)],
    body: rows.map((row) => columns.map((col) => String(col.accessor(row) ?? ""))),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [16, 122, 87] },
  });
  doc.save(filename);
};

export interface ReportStat {
  label: string;
  value: string;
}

export const downloadReportPdf = async <T>(
  filename: string,
  title: string,
  stats: ReportStat[],
  rows: T[],
  columns: CsvColumn<T>[],
) => {
  const { jsPDF, autoTable } = await loadPdfTools();
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(16);
  doc.text(title, 14, 15);
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(`Generated ${new Date().toLocaleString()}`, 14, 21);
  doc.setTextColor(0);

  const statsStartY = 29;
  doc.setFontSize(10);
  stats.forEach((stat, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    doc.text(`${stat.label}: ${stat.value}`, 14 + col * 140, statsStartY + row * 6);
  });
  const tableStartY = statsStartY + Math.ceil(stats.length / 2) * 6 + 6;

  autoTable(doc, {
    startY: tableStartY,
    head: [columns.map((col) => col.header)],
    body: rows.map((row) => columns.map((col) => String(col.accessor(row) ?? ""))),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [16, 122, 87] },
  });
  doc.save(filename);
};

export const downloadExcel = async <T>(filename: string, sheetName: string, rows: T[], columns: CsvColumn<T>[]) => {
  const { buildXlsx } = await import("./xlsx");
  const file = buildXlsx(
    sheetName,
    columns.map((column) => column.header),
    rows.map((row) => columns.map((column) => column.accessor(row))),
  );
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  downloadBlob(filename, new Blob([file as BlobPart], { type }));
};

/**
 * No Google OAuth/Sheets API credentials are configured for this app, so
 * this can't create or populate a sheet automatically. Instead it copies
 * the data as tab-separated values (so a paste lands in the right columns)
 * and opens a blank Google Sheet for the user to paste into.
 */
export const exportToGoogleSheets = async <T>(rows: T[], columns: CsvColumn<T>[]) => {
  const escapeCell = (value: unknown) =>
    String(value ?? "")
      .replace(/\t/g, " ")
      .replace(/\r?\n/g, " ");
  const header = columns.map((col) => escapeCell(col.header)).join("\t");
  const body = rows.map((row) => columns.map((col) => escapeCell(col.accessor(row))).join("\t")).join("\n");
  const tsv = `${header}\n${body}`;

  await navigator.clipboard.writeText(tsv);
  window.open("https://sheets.new", "_blank", "noopener,noreferrer");
};
