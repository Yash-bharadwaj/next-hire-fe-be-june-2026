export type CsvColumn<T> = {
  header: string;
  accessor: (row: T) => string | number | boolean | null | undefined;
};

export const downloadBlob = (filename: string, blob: Blob) => {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Safari only starts to read it after this has run.
  setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
};

/** Spreadsheets run text that starts like this as a formula. Phone numbers and amounts are fine. */
const looksLikeFormula = (text: string) => /^[=@\t\r]|^[+-](?![\d\s().-]*$)/.test(text);

const escapeCsv = (value: unknown) => {
  if (value === null || value === undefined) return "";
  const str = looksLikeFormula(String(value)) ? `'${value}` : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const buildCsv = <T>(rows: T[], columns: CsvColumn<T>[]) =>
  [columns.map((col) => col.header), ...rows.map((row) => columns.map((col) => col.accessor(row)))]
    .map((cells) => cells.map(escapeCsv).join(","))
    .join("\n");

/** Without this mark at the start, Excel shows names such as "Zoë" wrong. */
const IS_UTF8 = "\uFEFF";

export const downloadCsv = <T>(filename: string, rows: T[], columns: CsvColumn<T>[]) =>
  downloadBlob(filename, new Blob([IS_UTF8, buildCsv(rows, columns)], { type: "text/csv;charset=utf-8;" }));
