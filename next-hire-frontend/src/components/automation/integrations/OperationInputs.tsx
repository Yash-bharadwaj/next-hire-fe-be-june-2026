import { DetailText } from "@/components/automation/DetailText";
import type { FieldInfo } from "@/lib/automations";
import type { FieldKind, Operation } from "@/services/connectionTypes";

const HINTS: Record<FieldKind, string | undefined> = {
  text: undefined,
  number: "A number",
  yes_no: "Yes or No",
  date: "A date, such as 2026-12-31",
  list: "Separated by commas",
};

interface OperationInputsProps {
  operation: Operation;
  values: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
  /** The details of a record that can be put in. Empty for a test. */
  fields: FieldInfo[];
}

/** One text for everything that is filled in each time. */
export const OperationInputs = ({ operation, values, onChange, fields }: OperationInputsProps) => (
  <>
    {operation.fields
      .filter(({ value }) => value === undefined)
      .map(({ key, name, label, type = "text", hint, required, long }) => (
        <DetailText
          key={key}
          label={label || name}
          required={required}
          value={values[key] ?? ""}
          onChange={(text) => onChange({ ...values, [key]: text })}
          fields={fields}
          maxLength={5000}
          rows={long ? 3 : undefined}
          hint={hint ?? HINTS[type]}
        />
      ))}
  </>
);
