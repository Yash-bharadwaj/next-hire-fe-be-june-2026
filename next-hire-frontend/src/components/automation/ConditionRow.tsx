import { Trash2 } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Combobox } from "@/components/ui/combobox";
import { needsValue, operatorsFor, type FieldInfo } from "@/lib/automations";
import type { Catalogue, Condition } from "@/services/automationService";
import { ValueInput } from "./ValueInput";

interface ConditionRowProps {
  catalogue: Catalogue;
  /** What this condition can look at. */
  fields: FieldInfo[];
  condition: Condition;
  onChange: (condition: Condition) => void;
  onRemove: () => void;
}

/** "Job: Priority" "is" "High" */
export const ConditionRow = ({ catalogue, fields, condition, onChange, onRemove }: ConditionRowProps) => {
  const field = fields.find(({ path }) => path === condition.field);
  const operators = operatorsFor(catalogue, field);

  // Another field has other comparisons and values, so those start again.
  const handleField = (path: string) => {
    const next = fields.find((other) => other.path === path);
    onChange({ field: path, operator: operatorsFor(catalogue, next)[0]?.value ?? "" });
  };

  return (
    <div className="flex items-start gap-2">
      <div className="grid min-w-0 flex-1 gap-2 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
        <Combobox
          options={fields.map(({ path, fullLabel }) => ({ value: path, label: fullLabel }))}
          value={condition.field}
          onChange={handleField}
          placeholder="Choose a detail"
          searchPlaceholder="Search details..."
          listClassName="w-80"
          align="start"
        />
        <OptionSelect
          value={condition.operator}
          onChange={(operator) => onChange({ ...condition, operator })}
          options={operators}
          disabled={!field}
          placeholder="Compare"
          aria-label="Comparison"
        />
        {field && needsValue(condition.operator) && (
          <ValueInput
            field={field}
            value={condition.value === undefined ? "" : String(condition.value)}
            onChange={(value) => onChange({ ...condition, value })}
            label="Value"
          />
        )}
      </div>
      <IconButton label="Remove Condition" icon={Trash2} size="icon" danger onClick={onRemove} />
    </div>
  );
};
