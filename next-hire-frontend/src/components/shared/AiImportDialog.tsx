import { useState } from "react";
import { Sparkles } from "lucide-react";
import { AiProgress } from "@/components/shared/AiProgress";
import { Field } from "@/components/shared/Field";
import { FileDropzone } from "@/components/shared/FileDropzone";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

interface AiImportDialogProps {
  title: string;
  description: string;
  /** Name of the file or text box. */
  label: string;
  /** Shown one after the other while AI reads. */
  steps: string[];
  submitLabel: string;
  onClose: () => void;
  /** Give one of the two: the dialog asks for a file or for text. Returns whether it worked. */
  onSubmitFile?: (file: File) => Promise<boolean>;
  onSubmitText?: (text: string) => Promise<boolean>;
  placeholder?: string;
}

/** Turns a document or a pasted text into a record with AI. Mount it to open it. */
export const AiImportDialog = ({
  title,
  description,
  label,
  steps,
  submitLabel,
  onClose,
  onSubmitFile,
  onSubmitText,
  placeholder,
}: AiImportDialogProps) => {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = onSubmitFile ? file !== null : text.trim() !== "";

  const submit = async () => {
    setBusy(true);
    const done = file && onSubmitFile ? await onSubmitFile(file) : await onSubmitText?.(text.trim());
    setBusy(false);
    if (done) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent size={onSubmitFile ? "sm" : "md"}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Field label={label}>
          {onSubmitFile ? (
            <FileDropzone
              file={file}
              onChange={setFile}
              accept=".pdf,.doc,.docx,.txt"
              hint="PDF, DOC, DOCX or TXT, up to 10 MB"
              busy={busy}
            />
          ) : (
            <Textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              disabled={busy}
              rows={8}
              placeholder={placeholder}
            />
          )}
        </Field>
        {busy && <AiProgress steps={steps} />}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!ready} loading={busy}>
            <Sparkles />
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
