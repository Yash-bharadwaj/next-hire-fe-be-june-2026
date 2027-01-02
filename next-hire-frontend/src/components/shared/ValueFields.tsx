import type { ReactNode } from "react";
import { CitySelect, CountrySelect, CurrencySelect, StateSelect } from "@/components/location-fields";
import { CheckField } from "@/components/shared/CheckField";
import { DatePicker } from "@/components/shared/DatePicker";
import { Field } from "@/components/shared/Field";
import { RemovableChip } from "@/components/shared/RemovableChip";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { PhoneInput } from "@/components/shared/PhoneInput";
import { StarRating } from "@/components/shared/StarRating";
import { TagInput } from "@/components/shared/TagInput";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { FormField, FormValue, FormValues } from "@/lib/valueForm";

interface ValueFieldsProps {
  fields: FormField[];
  values: FormValues;
  onChange: (changes: FormValues) => void;
  disabled?: boolean;
  /** As many fields side by side as there is room for, for the rows of a list. */
  dense?: boolean;
  /** Shown after the short fields, for something that can't be changed here. */
  extra?: ReactNode;
}

const isWide = ({ type }: FormField) => type === "multiline" || type === "tags";

/** A simple form from a list of fields: short ones in two columns, long ones below. */
export const ValueFields = ({ fields, values, onChange, disabled = false, dense = false, extra }: ValueFieldsProps) => {
  const renderControl = (field: FormField) => {
    const { name, type = "text", placeholder, notBefore } = field;
    const value = values[name];
    const change = (next: FormValue) => onChange({ [name]: next });

    if (Array.isArray(value)) {
      if (!disabled) return <TagInput value={value} onChange={change} placeholder={placeholder} tone={field.tone} />;
      if (value.length === 0) return <p className="text-sm text-muted-foreground">{field.empty}</p>;
      return (
        <div className="flex flex-wrap gap-2">
          {value.map((tag) => (
            <RemovableChip key={tag} label={tag} tone={field.tone} />
          ))}
        </div>
      );
    }

    const country = String(values.country ?? "");
    const state = String(values.state ?? "");
    switch (type) {
      case "multiline":
        return (
          <Textarea
            value={value}
            onChange={(event) => change(event.target.value)}
            disabled={disabled}
            rows={field.rows ?? 4}
            placeholder={placeholder}
          />
        );
      case "select":
        return (
          <OptionSelect
            value={value}
            onChange={change}
            disabled={disabled}
            placeholder={`Select ${field.label.toLowerCase()}`}
            options={field.options ?? []}
          />
        );
      case "search":
        return (
          <Combobox
            value={value}
            onChange={change}
            disabled={disabled}
            placeholder={placeholder ?? `Select ${field.label.toLowerCase()}`}
            options={field.options ?? []}
          />
        );
      case "phone":
        return <PhoneInput value={value} onChange={change} disabled={disabled} placeholder={placeholder} />;
      case "rating":
        return (
          <StarRating value={Number(value)} onChange={disabled ? undefined : (rating) => change(`${rating || ""}`)} />
        );
      case "date":
        return (
          <DatePicker
            value={value}
            min={(notBefore && String(values[notBefore] ?? "")) || field.min}
            onChange={change}
            required={field.required}
            disabled={disabled}
          />
        );
      case "country":
        return (
          <CountrySelect
            value={value}
            disabled={disabled}
            onChange={(next) => onChange({ country: next, state: "", city: "" })}
          />
        );
      case "currency":
        return <CurrencySelect value={value || "USD"} disabled={disabled} onChange={change} />;
      case "state":
        return (
          <StateSelect
            country={country}
            value={value}
            disabled={disabled}
            onChange={(next) => onChange({ state: next, city: "" })}
          />
        );
      case "city":
        return <CitySelect country={country} state={state} value={value} disabled={disabled} onChange={change} />;
      default:
        return (
          <Input
            type={type}
            min={type === "number" ? 0 : undefined}
            max={field.max}
            step={type === "number" && !field.whole ? "any" : undefined}
            value={value}
            onChange={(event) => change(event.target.value)}
            disabled={disabled || field.locked}
            placeholder={placeholder}
          />
        );
    }
  };

  const renderField = (field: FormField) =>
    field.type === "check" ? (
      <CheckField
        key={field.name}
        className="self-end pb-2"
        label={field.label}
        checked={values[field.name] === "true"}
        disabled={disabled}
        onChange={(checked) => onChange({ [field.name]: String(checked) })}
      />
    ) : (
      <Field key={field.name} label={field.label} required={!disabled && field.required} hint={field.hint}>
        {renderControl(field)}
      </Field>
    );

  // Long fields have a line of their own, where they are in the list. Short ones in a row share theirs.
  const groups = fields.reduce<FormField[][]>((all, field) => {
    const last = all[all.length - 1];
    if (last && !isWide(field) && !isWide(last[0])) last.push(field);
    else all.push([field]);
    return all;
  }, []);
  const lastShort = groups.map(([first]) => isWide(first)).lastIndexOf(false);

  return (
    <div className={cn("flex flex-col", dense ? "gap-3" : "gap-6")}>
      {groups.map((group, index) =>
        isWide(group[0]) ? (
          renderField(group[0])
        ) : (
          <div
            key={group[0].name}
            className={cn(
              "grid grid-cols-1",
              dense ? "gap-3 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]" : "gap-6 md:grid-cols-2",
            )}
          >
            {group.map(renderField)}
            {index === lastShort && extra}
          </div>
        ),
      )}
    </div>
  );
};
