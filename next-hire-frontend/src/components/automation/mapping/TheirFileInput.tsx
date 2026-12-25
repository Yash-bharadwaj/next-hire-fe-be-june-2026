import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { FileDropzone } from "@/components/shared/FileDropzone";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface TheirFileInputProps {
  /** Told the text of the file, once it is chosen or pasted. */
  onText: (text: string) => void;
  /** The text is being read. */
  busy: boolean;
  /** What a pasted text is for, such as "Read it". */
  buttonText: string;
  placeholder?: string;
  /** The kinds of file, such as ".json,application/json". */
  accept?: string;
  /** What the kinds are called. */
  kinds?: string;
  /** In MB. */
  largest?: number;
}

/** A file of another system: dropped, chosen or pasted. */
export const TheirFileInput = ({
  onText,
  busy,
  buttonText,
  placeholder,
  accept = ".json,application/json",
  kinds = "JSON or JSON Schema",
  largest = 5,
}: TheirFileInputProps) => {
  const [file, setFile] = useState<File | null>(null);
  const [pasted, setPasted] = useState("");

  const handleFile = async (chosen: File | null) => {
    if (!chosen) return;
    if (chosen.size > largest * 1_000_000) {
      toast.error(`This file is too big. Up to ${largest} MB fits.`);
      return;
    }
    setFile(chosen);
    try {
      onText(await chosen.text());
    } catch {
      toast.error("Couldn't open this file. Try to choose it again.");
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field label="Upload the file" className="flex flex-col">
        <FileDropzone
          file={file}
          onChange={handleFile}
          accept={accept}
          hint={`${kinds}, up to ${largest} MB`}
          busy={busy && !!file}
          className="flex-1"
        />
      </Field>
      <div className="space-y-2">
        <Field label="Or paste it">
          <Textarea
            rows={6}
            className="font-mono text-xs"
            value={pasted}
            onChange={({ target }) => setPasted(target.value)}
            placeholder={placeholder}
            spellCheck={false}
          />
        </Field>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !pasted.trim()}
          loading={busy && !file}
          onClick={() => {
            setFile(null);
            onText(pasted);
          }}
        >
          {buttonText}
        </Button>
      </div>
    </div>
  );
};
