import { Spinner } from "@/components/ui/spinner";
import { useRef, useState, type DragEvent } from "react";
import { FileText, UploadCloud } from "lucide-react";
import { useFieldProps } from "@/components/ui/field-context";
import { formatFileSize } from "@/lib/format";
import { cn } from "@/lib/utils";

interface FileDropzoneProps {
  file: File | null;
  onChange: (file: File | null) => void;
  /** File types to offer, as in the `accept` attribute of an input. */
  accept: string;
  /** What fits, for example "PDF, DOC or DOCX, up to 5 MB". */
  hint?: string;
  /** The chosen file is being sent or read. */
  busy?: boolean;
  className?: string;
}

/** The box to click or drop a file on. */
export const FileDropzone = ({ file, onChange, accept, hint, busy = false, className }: FileDropzoneProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const field = useFieldProps();

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped && !busy) onChange(dropped);
  };

  const Icon = file ? FileText : UploadCloud;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={busy}
        className="hidden"
        onChange={(event) => {
          onChange(event.target.files?.[0] ?? null);
          // Lets the same file be picked again after it was removed or failed.
          event.target.value = "";
        }}
      />
      <button
        type="button"
        {...field}
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(!busy);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
          dragging
            ? "border-primary bg-primary/5"
            : "border-input enabled:hover:border-primary enabled:hover:bg-surface",
          className,
        )}
      >
        {busy ? (
          <Spinner className="size-8 text-primary" />
        ) : (
          <Icon className={cn("h-8 w-8", file ? "text-primary" : "text-muted-foreground/70")} />
        )}
        <span className="max-w-full truncate text-sm font-medium text-foreground">
          {file ? file.name : "Drop a file here, or click to choose one"}
        </span>
        <span className="text-xs text-muted-foreground">
          {file ? `${formatFileSize(file.size)}${busy ? "" : ", click to change"}` : hint}
        </span>
      </button>
    </>
  );
};
