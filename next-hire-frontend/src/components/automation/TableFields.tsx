import { Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FieldInfo } from "@/lib/automations";
import { removeAt, replaceAt } from "@/lib/lists";
import { withColumns } from "@/lib/templates";
import type { Block } from "@/services/templateService";
import { DetailText } from "./DetailText";

const MAX_COLUMNS = 8;
const MAX_ROWS = 60;

type TableBlock = Extract<Block, { type: "table" }>;

interface TableFieldsProps {
  block: TableBlock;
  fields: FieldInfo[];
  onChange: (block: TableBlock) => void;
}

/** A table that the person fills in, such as Basic and HRA with their amounts. */
export const TableFields = ({ block, fields, onChange }: TableFieldsProps) => {
  const { columns, rows } = block;
  const grid = { gridTemplateColumns: `repeat(${columns.length}, minmax(9rem, 1fr)) 2.25rem` };
  return (
    <div className="space-y-3">
      <Field label="Number of Columns" className="max-w-48">
        <OptionSelect
          value={String(columns.length)}
          onChange={(count) => onChange(withColumns(block, Number(count)))}
          options={Array.from({ length: MAX_COLUMNS }, (_, index) => ({
            value: String(index + 1),
            label: String(index + 1),
          }))}
        />
      </Field>
      <div className="space-y-3 overflow-x-auto pb-2">
        <div className="grid items-end gap-2" style={grid}>
          {columns.map((column, index) => (
            <Field key={index} label={`Column ${index + 1}`} required>
              <Input
                value={column}
                onChange={({ target }) => onChange({ ...block, columns: replaceAt(columns, index, target.value) })}
                maxLength={120}
                placeholder={index ? "Monthly" : "Component"}
              />
            </Field>
          ))}
          <span />
        </div>
        {rows.map((row, line) => (
          <div key={line} className="grid items-end gap-2 border-t pt-3" style={grid}>
            {columns.map((column, index) => (
              <DetailText
                key={index}
                label={column || `Column ${index + 1}`}
                value={row[index] ?? ""}
                onChange={(text) => onChange({ ...block, rows: replaceAt(rows, line, replaceAt(row, index, text)) })}
                fields={fields}
                maxLength={1000}
              />
            ))}
            <IconButton
              label="Remove Row"
              icon={Trash2}
              size="icon"
              danger
              onClick={() => onChange({ ...block, rows: removeAt(rows, line) })}
            />
          </div>
        ))}
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={rows.length >= MAX_ROWS}
        onClick={() => onChange({ ...block, rows: [...rows, columns.map(() => "")] })}
      >
        <Plus />
        Add Row
      </Button>
    </div>
  );
};
