import { useState } from "react";
import { Code, FileDown, Printer, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/errors";
import { downloadPage, printPage } from "@/lib/pages";
import type { FileFormat } from "@/services/templateService";

interface PageActionsProps {
  /** Becomes the name of the file. */
  title: string;
  getFile: (format: FileFormat) => Promise<Blob>;
  disabled?: boolean;
}

const ACTIONS: { id: string; label: string; icon: LucideIcon; format: FileFormat }[] = [
  { id: "print", label: "Print", icon: Printer, format: "html" },
  { id: "pdf", label: "PDF", icon: FileDown, format: "pdf" },
  { id: "html", label: "HTML", icon: Code, format: "html" },
];

/** Prints or downloads a finished email or document, as the server makes it. */
export const PageActions = ({ title, getFile, disabled }: PageActionsProps) => {
  const [busy, setBusy] = useState<string>();

  const act = async (id: string, format: FileFormat) => {
    setBusy(id);
    try {
      const file = await getFile(format);
      if (id === "print") await printPage(title, await file.text());
      else {
        downloadPage(title, format, file);
        toast.success(`${format.toUpperCase()} downloaded`);
      }
    } catch (error) {
      toast.error(getErrorMessage(error, id === "print" ? "Couldn't print it" : "Couldn't create the file"));
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      {ACTIONS.map(({ id, label, icon: Icon, format }) => (
        <Button
          key={id}
          variant="outline"
          size="sm"
          disabled={disabled || !!busy}
          loading={busy === id}
          onClick={() => act(id, format)}
        >
          {busy !== id && <Icon />}
          {label}
        </Button>
      ))}
    </div>
  );
};
