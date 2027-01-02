import type { ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recordFields } from "@/lib/automations";
import { removeAt, replaceAt } from "@/lib/lists";
import { listOptions } from "@/lib/templates";
import type { Catalogue } from "@/services/automationService";
import type { Block } from "@/services/templateService";
import { DetailText } from "./DetailText";
import { TableFields } from "./TableFields";

const MAX_ROWS = 60;

interface BlockFieldsProps {
  block: Block;
  /** What the template is about. */
  module: string;
  catalogue: Catalogue;
  onChange: (block: Block) => void;
  /** The buttons that move or remove the part. */
  actions: ReactNode;
}

const PartHeader = ({ title, actions }: { title: string; actions: ReactNode }) => (
  <div className="flex items-center justify-between gap-2">
    <h3 className="text-sm font-medium text-foreground/80">{title}</h3>
    {actions}
  </div>
);

/** As many lines as the text has, within reason. */
const linesOf = (text: string) => Math.min(Math.max(text.split("\n").length + Math.floor(text.length / 70), 2), 10);

/** The controls of one part of an email or document. */
export const BlockFields = ({ block, module, catalogue, onChange, actions }: BlockFieldsProps) => {
  const fields = recordFields(catalogue, module);
  switch (block.type) {
    case "heading":
      return (
        <DetailText
          label="Heading"
          required
          value={block.text}
          onChange={(text) => onChange({ ...block, text })}
          fields={fields}
          maxLength={200}
          actions={actions}
        />
      );
    case "text":
      return (
        <DetailText
          label="Text"
          required
          rows={linesOf(block.text)}
          value={block.text}
          onChange={(text) => onChange({ ...block, text })}
          fields={fields}
          maxLength={5000}
          actions={actions}
        />
      );
    case "code":
      return (
        <div className="space-y-4">
          <DetailText
            label="QR Code Link"
            required
            value={block.text}
            onChange={(text) => onChange({ ...block, text })}
            fields={fields}
            maxLength={500}
            placeholder="https://"
            hint="The web address or text that the QR code holds."
            actions={actions}
          />
          <Field label="Caption">
            <Input
              value={block.label ?? ""}
              onChange={({ target }) => onChange({ ...block, label: target.value })}
              maxLength={120}
            />
          </Field>
        </div>
      );
    case "list": {
      const options = listOptions(catalogue, module);
      return (
        <Field label="List" required labelAction={actions} hint="Every entry is added when the page is created.">
          <OptionSelect
            value={options.some(({ value }) => value === block.list) ? block.list : ""}
            onChange={(list) => onChange({ ...block, list })}
            options={options}
            disabled={!options.length}
            placeholder={options.length || !module ? "Choose a list" : "There are no lists for this"}
          />
        </Field>
      );
    }
    case "details":
      return (
        <div className="space-y-3">
          <PartHeader title="Details" actions={actions} />
          {block.rows.map((row, index) => {
            const change = (changes: Partial<typeof row>) =>
              onChange({ ...block, rows: replaceAt(block.rows, index, { ...row, ...changes }) });
            return (
              <div key={index} className="flex items-end gap-2">
                <div className="grid min-w-0 flex-1 items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                  <Field label="Name" required>
                    <Input
                      value={row.label}
                      onChange={({ target }) => change({ label: target.value })}
                      maxLength={120}
                      placeholder="First day"
                    />
                  </Field>
                  <DetailText
                    label="Shows"
                    required
                    value={row.text}
                    onChange={(text) => change({ text })}
                    fields={fields}
                    maxLength={1000}
                  />
                </div>
                <IconButton
                  label="Remove Row"
                  icon={Trash2}
                  size="icon"
                  danger
                  onClick={() => onChange({ ...block, rows: removeAt(block.rows, index) })}
                />
              </div>
            );
          })}
          <Button
            variant="outline"
            size="sm"
            disabled={block.rows.length >= MAX_ROWS}
            onClick={() => onChange({ ...block, rows: [...block.rows, { label: "", text: "" }] })}
          >
            <Plus />
            Add Row
          </Button>
        </div>
      );
    case "table":
      return (
        <div className="space-y-3">
          <PartHeader title="Table" actions={actions} />
          <TableFields block={block} fields={fields} onChange={onChange} />
        </div>
      );
    case "line":
      return <PartHeader title="Line" actions={actions} />;
  }
};
