import { useState } from "react";
import { toast } from "sonner";
import { downloadCsv, type CsvColumn } from "@/utils/csv";
import { downloadPdf, downloadExcel, exportToGoogleSheets } from "@/utils/exportData";

interface UseEntityExportOptions<T> {
  /** Loads every record to export, not only the ones on screen. */
  fetchRows: () => Promise<T[]>;
  columns: CsvColumn<T>[];
  // e.g. "jobs", "business-partners" - used in the downloaded filename.
  filenameSlug: string;
  // e.g. "Jobs", "Business Partners" - passed through to the PDF/Excel doc title.
  docTitle: string;
  // e.g. "Jobs", "Business partners" - plural, used in toast copy
  // ("{toastLabel} exported as CSV" / "No {toastLabel.toLowerCase()} to export").
  toastLabel: string;
  // e.g. "Job", "Business partner" - singular, used in the Sheets-copy toast.
  toastLabelSingular: string;
  // Some pages (e.g. Placements) re-check the user's role inside each
  // handler even though the Export button is already only rendered for
  // that role - an extra defensive guard, preserved exactly where it
  // existed rather than dropped or added elsewhere.
  guard?: { check: () => boolean; message: string };
}

// The CSV/PDF/Excel/Sheets export handlers (and their "nothing to export"/
// success/failure toast copy) were duplicated near-identically across every
// list page that has an Export dropdown. This captures that once; each page
// still owns its own column definitions and exact label strings, since those
// genuinely differ.
export function useEntityExport<T>({
  fetchRows,
  columns,
  filenameSlug,
  docTitle,
  toastLabel,
  toastLabelSingular,
  guard,
}: UseEntityExportOptions<T>) {
  const [exporting, setExporting] = useState(false);
  const emptyMessage = `No ${toastLabel.toLowerCase()} to export`;
  const timestamp = () => new Date().toISOString().replace(/[:.]/g, "-");

  const passesGuard = () => {
    if (guard && !guard.check()) {
      toast.error(guard.message);
      return false;
    }
    return true;
  };

  const runExport = async (
    download: (rows: T[]) => void | Promise<void>,
    successMessage: string,
    failureMessage = `Failed to export ${toastLabel.toLowerCase()}`
  ) => {
    if (exporting || !passesGuard()) return;
    try {
      setExporting(true);
      const rows = await fetchRows();
      if (!rows.length) {
        toast.error(emptyMessage);
        return;
      }
      await download(rows);
      toast.success(successMessage);
    } catch {
      toast.error(failureMessage);
    } finally {
      setExporting(false);
    }
  };

  const fileName = (extension: string) => `${filenameSlug}-export-${timestamp()}.${extension}`;

  const handleExportCsv = () =>
    runExport((rows) => downloadCsv(fileName("csv"), rows, columns), `${toastLabel} exported as CSV`);

  const handleExportPdf = () =>
    runExport((rows) => downloadPdf(fileName("pdf"), docTitle, rows, columns), `${toastLabel} exported as PDF`);

  const handleExportExcel = () =>
    runExport((rows) => downloadExcel(fileName("xlsx"), docTitle, rows, columns), `${toastLabel} exported as Excel`);

  const handleExportGoogleSheets = () =>
    runExport(
      (rows) => exportToGoogleSheets(rows, columns),
      `${toastLabelSingular} data copied — paste (Cmd/Ctrl+V) into the new sheet`,
      "Couldn't copy to clipboard. Try CSV or Excel export instead."
    );

  return { exporting, handleExportCsv, handleExportPdf, handleExportExcel, handleExportGoogleSheets };
}
