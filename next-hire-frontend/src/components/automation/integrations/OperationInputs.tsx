import { useState } from "react";
import { DetailText } from "@/components/automation/DetailText";
import { formatCount } from "@/lib/format";
import type { FieldInfo } from "@/lib/automations";
import type { FieldKind, Operation, OperationField } from "@/services/connectionTypes";
import { More } from "../More";

const HINTS: Record<FieldKind, string | undefined> = {
  text: undefined,
  number: "A number",
  yes_no: "Yes or No",
  date: "A date, such as 2026-12-31",
  list: "Separated by commas",
};

/** With more empty fields than this that aren't needed, they are folded away. */
const FEW = 6;

interface OperationInputsProps {
  operation: Operation;
  values: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
  /** The details of a record that can be put in. Empty for a test. */
  fields: FieldInfo[];
}

/** One text for everything that is filled in each time. */
export const OperationInputs = ({ operation, values, onChange, fields }: OperationInputsProps) => {
  // What is filled in under "more fields" stays there while the person types.
  const [inMore, setInMore] = useState<string[]>([]);
  const inputs = operation.fields.filter(({ value }) => value === undefined);
  const others = inputs.filter(({ key, required }) => !required && (!values[key] || inMore.includes(key)));
  const isFolded = others.length > FEW;

  const showInput = ({ key, name, label, type = "text", hint, required, long }: OperationField) => (
    <DetailText
      key={key}
      label={label || name}
      required={required}
      value={values[key] ?? ""}
      onChange={(text) => {
        if (isFolded && !required && !values[key]) setInMore([...inMore, key]);
        onChange({ ...values, [key]: text });
      }}
      fields={fields}
      maxLength={5000}
      rows={long ? 3 : undefined}
      hint={hint ?? HINTS[type]}
    />
  );

  if (!isFolded) return <>{inputs.map(showInput)}</>;
  return (
    <>
      {inputs.filter((field) => !others.includes(field)).map(showInput)}
      <More title={`${formatCount(others.length, "more field")} that can stay empty`}>{others.map(showInput)}</More>
    </>
  );
};
