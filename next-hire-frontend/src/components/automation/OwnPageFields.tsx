import { useRef, useState } from "react";
import { FileUp, Replace, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { SectionCard } from "@/components/shared/SectionCard";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/useAction";
import { recordFields } from "@/lib/automations";
import { replaceWords, toBase64 } from "@/lib/ownPage";
import type { Catalogue } from "@/services/automationService";
import { templateService } from "@/services/templateService";
import { DetailText } from "./DetailText";
import { More } from "./More";

const LONGEST_PAGE = 1_000_000;

interface UploadPageProps {
  label: string;
  onRead: (page: string) => void;
}

/** Takes an HTML or Word file as the page of a document. */
export const UploadPage = ({ label, onRead }: UploadPageProps) => {
  const input = useRef<HTMLInputElement>(null);
  const reading = useAction();
  const handleFile = async (file?: File) => {
    if (!file) return;
    const page = await reading.run(async () => templateService.readPage(await toBase64(file)), {
      success: `${file.name} is in the editor`,
      failure: "Couldn't read the file",
    });
    if (page) onRead(page);
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".html,.htm,.docx"
        aria-label="HTML or Word file"
        className="hidden"
        onChange={({ target }) => {
          void handleFile(target.files?.[0]);
          target.value = "";
        }}
      />
      <Button variant="outline" size="sm" loading={reading.busy} onClick={() => input.current?.click()}>
        {!reading.busy && <FileUp />}
        {label}
      </Button>
    </>
  );
};

interface OwnPageFieldsProps {
  page: string;
  module: string;
  catalogue: Catalogue;
  /** Undefined takes the page away, so the document is written here again. */
  onChange: (page: string | undefined) => void;
}

/** A document of somebody's own design: where its details go. */
export const OwnPageFields = ({ page, module, catalogue, onChange }: OwnPageFieldsProps) => {
  const [words, setWords] = useState("");
  const [path, setPath] = useState("");
  const fields = recordFields(catalogue, module);

  const handleReplace = () => {
    const { page: next, count } = replaceWords(page, words, `{{${path}}}`);
    if (!count) {
      toast.error(`"${words.trim()}" is not in the document. Write it as it stands there.`);
      return;
    }
    onChange(next);
    setWords("");
    setPath("");
    toast.success(`Replaced in ${count} ${count === 1 ? "place" : "places"}`);
  };

  return (
    <SectionCard
      title="Your Own Document"
      tone="blue"
      contentClassName="space-y-4"
      action={
        <div className="flex flex-wrap gap-2">
          <UploadPage label="Replace File" onRead={onChange} />
          <Button variant="outline" size="sm" onClick={() => onChange(undefined)}>
            <Trash2 />
            Remove
          </Button>
        </div>
      }
    >
      <p className="text-sm text-muted-foreground">
        The document keeps its design and its pages. Say which words change each time, such as a name or a salary, and
        which detail takes their place.
      </p>
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <Field label="Words in the Document">
          <Input
            value={words}
            onChange={({ target }) => setWords(target.value)}
            maxLength={300}
            placeholder="Such as: [Candidate Name]"
          />
        </Field>
        <Field label="Detail">
          <Combobox
            value={path}
            options={fields.map(({ path: value, fullLabel }) => ({ value, label: fullLabel }))}
            onChange={setPath}
            placeholder={module ? "Choose a detail" : "Choose what it is about first"}
            searchPlaceholder="Search details..."
            disabled={!fields.length}
          />
        </Field>
        <Button variant="outline" disabled={!words.trim() || !path} onClick={handleReplace}>
          <Replace />
          Replace
        </Button>
      </div>
      <More title="Edit the HTML">
        <DetailText
          label="HTML"
          rows={14}
          value={page}
          onChange={onChange}
          fields={fields}
          maxLength={LONGEST_PAGE}
          hint="Scripts, and pictures from other websites, are left out."
        />
      </More>
    </SectionCard>
  );
};
