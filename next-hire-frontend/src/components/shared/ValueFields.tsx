import type { ReactNode } from "react";
import { CitySelect, CountrySelect, CurrencySelect, StateSelect } from "@/components/location-fields";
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
import type { FormField, FormValue, FormValues } from "@/lib/valueForm";

interface ValueFieldsProps {
  fields: FormField[];
  values: FormValues;
  onChange: (changes: FormValues) => void;
  disabled?: boolean;
  /** Shown after the short fields, for something that can't be changed here. */
  extra?: ReactNode;
}

const isWide = ({ type }: FormField) => type === "multiline" || type === "tags";

/** A simple form from a list of fields: short ones in two columns, long ones below. */
export const ValueFields = ({ fields, values, onChange, disabled = false, extra }: ValueFieldsProps) => {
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
            rows={4}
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
            placeholder={`Select ${field.label.toLowerCase()}`}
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
            min={notBefore ? String(values[notBefore] ?? "") || undefined : undefined}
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

  const renderField = (field: FormField) => (
    <Field key={field.name} label={field.label} required={!disabled && field.required} hint={field.hint}>
      {renderControl(field)}
    </Field>
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 empty:hidden md:grid-cols-2">
        {fields.filter((field) => !isWide(field)).map(renderField)}
        {extra}
      </div>
      {fields.filter(isWide).map(renderField)}
    </div>
  );
};
