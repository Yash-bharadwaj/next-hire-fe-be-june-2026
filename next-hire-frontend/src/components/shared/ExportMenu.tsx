import { useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText, Sheet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { downloadCsv, type CsvColumn } from "@/utils/csv";
import { downloadExcel, downloadPdf, exportToGoogleSheets } from "@/utils/exportData";

export interface ExportOptions<T> {
  /** What is exported, for example "Business partners". Used in the title and messages. */
  name: string;
  /** Start of the file name, for example "business-partners". */
  fileName: string;
  columns: CsvColumn<T>[];
  /** Stands under the title of a PDF, for example the period. */
  about?: string;
  /** Loads every record to export, not only the ones on screen. */
  fetchRows: () => Promise<T[]> | T[];
}

const FORMATS = [
  { id: "csv", label: "Export as CSV", icon: FileText },
  { id: "pdf", label: "Export as PDF", icon: FileText },
  { id: "xlsx", label: "Export as Excel", icon: FileSpreadsheet },
  { id: "sheets", label: "Export to Google Sheets", icon: Sheet },
] as const;

type Format = (typeof FORMATS)[number]["id"];

const DONE: Record<Format, (name: string) => string> = {
  csv: (name) => `${name} exported as CSV`,
  pdf: (name) => `${name} exported as PDF`,
  xlsx: (name) => `${name} exported as Excel`,
  sheets: (name) => `${name} copied. Paste (Cmd/Ctrl+V) into the new sheet`,
};

/** The Export button of every list and report. */
export const ExportMenu = <T,>({ name, fileName, columns, about, fetchRows }: ExportOptions<T>) => {
  const [exporting, setExporting] = useState(false);

  const save = (format: Format, rows: T[]): void | Promise<void> => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = `${fileName}-${timestamp}.${format}`;
    if (format === "csv") return downloadCsv(file, rows, columns);
    if (format === "pdf") return downloadPdf(file, name, rows, columns, about);
    if (format === "xlsx") return downloadExcel(file, name, rows, columns);
    return exportToGoogleSheets(rows, columns);
  };

  const run = async (format: Format) => {
    setExporting(true);
    try {
      const rows = await fetchRows();
      if (rows.length === 0) {
        toast.error(`No ${name.toLowerCase()} to export`);
        return;
      }
      await save(format, rows);
      toast.success(DONE[format](name));
    } catch {
      toast.error(
        format === "sheets"
          ? "Couldn't copy to the clipboard. Try CSV or Excel instead."
          : `Couldn't export ${name.toLowerCase()}`,
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" loading={exporting}>
          <Download />
          Export
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {FORMATS.map(({ id, label, icon: Icon }) => (
          <DropdownMenuItem key={id} onClick={() => run(id)}>
            <Icon />
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
