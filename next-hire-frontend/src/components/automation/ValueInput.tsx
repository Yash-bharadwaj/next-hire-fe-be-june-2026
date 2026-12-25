import { DatePicker } from "@/components/shared/DatePicker";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Input } from "@/components/ui/input";
import { choiceLabel, type FieldInfo } from "@/lib/automations";

interface ValueInputProps {
  field: FieldInfo;
  value: string;
  onChange: (value: string) => void;
  /** Only outside a `Field`, which already names it. */
  label?: string;
  /** Lets a choice be taken back, under this name. */
  anyLabel?: string;
}

const ANY = "any";

/** The control that fits a field: its choices, a date, a number or text. */
export const ValueInput = ({ field, value, onChange, label, anyLabel }: ValueInputProps) => {
  if (field.type === "choice" || field.type === "yes_no") {
    const options =
      field.type === "choice"
        ? (field.options ?? []).map((option) => ({ value: option, label: choiceLabel(field.path, option) }))
        : [
            { value: "true", label: "Yes" },
            { value: "false", label: "No" },
          ];
    return (
      <OptionSelect
        value={value || (anyLabel ? ANY : "")}
        onChange={(next) => onChange(next === ANY ? "" : next)}
        options={anyLabel ? [{ value: ANY, label: anyLabel }, ...options] : options}
        placeholder="Choose a value"
        aria-label={label}
      />
    );
  }
  if (field.type === "date") return <DatePicker value={value} onChange={onChange} required aria-label={label} />;
  return (
    <Input
      type={field.type === "number" ? "number" : "text"}
      step="any"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={anyLabel ?? "Value"}
      aria-label={label}
      maxLength={500}
    />
  );
};
