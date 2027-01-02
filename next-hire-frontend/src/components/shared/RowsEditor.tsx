import { Plus, Trash2 } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";
import { ValueFields } from "@/components/shared/ValueFields";
import { Button } from "@/components/ui/button";
import type { RecordList, RecordRow } from "@/hooks/useRecordEdit";
import { toFormValues } from "@/lib/valueForm";

interface RowsEditorProps {
  list: RecordList;
  rows: RecordRow[];
  onChange: (rows: RecordRow[]) => void;
  disabled?: boolean;
}

/** Entries of a list, to change, add and remove. */
export const RowsEditor = ({ list: { noun, fields, dense }, rows, onChange, disabled }: RowsEditorProps) => (
  <div className={dense ? "space-y-2" : "space-y-4"}>
    {rows.map((row, index) => (
      <div key={row.id} className={`flex items-start gap-2 rounded-lg border ${dense ? "px-3 py-2" : "p-4"}`}>
        <div className="min-w-0 flex-1">
          <ValueFields
            fields={fields}
            values={row}
            disabled={disabled}
            dense={dense}
            onChange={(changes) =>
              onChange(rows.map((known) => (known === row ? { ...known, ...changes, id: known.id } : known)))
            }
          />
        </div>
        <IconButton
          label={`Remove ${noun} ${index + 1}`}
          icon={Trash2}
          className="text-red-600 hover:bg-red-50"
          disabled={disabled}
          onClick={() => onChange(rows.filter((known) => known !== row))}
        />
      </div>
    ))}
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={() => onChange([...rows, { ...toFormValues(fields), id: crypto.randomUUID() }])}
    >
      <Plus />
      Add {noun.replace(/\b\w/g, (letter) => letter.toUpperCase())}
    </Button>
  </div>
);
