import { CitySelect, CountrySelect, StateSelect } from "@/components/location-fields";
import { Field, OptionalLabel } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { PhoneInput } from "@/components/shared/PhoneInput";
import { Input } from "@/components/ui/input";
import { INDUSTRY_OPTIONS, SIZE_OPTIONS, type CompanyDetails } from "@/lib/company";

interface CompanyFieldsProps {
  value: CompanyDetails;
  onChange: (changes: Partial<CompanyDetails>) => void;
  errors: Partial<Record<keyof CompanyDetails, string>>;
}

/** All that a company says about itself, when it signs up and later in its settings. */
export const CompanyFields = ({ value, onChange, errors }: CompanyFieldsProps) => {
  const text = (name: keyof CompanyDetails, placeholder: string, maxLength: number) => (
    <Input
      value={value[name]}
      onChange={({ target }) => onChange({ [name]: target.value })}
      placeholder={placeholder}
      maxLength={maxLength}
    />
  );
  const optional = (label: string) => <OptionalLabel>{label}</OptionalLabel>;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Company Name" required error={errors.name} className="sm:col-span-2">
        {text("name", "Acme Staffing", 120)}
      </Field>
      <Field label="Industry" required error={errors.industry}>
        <OptionSelect
          value={value.industry}
          onChange={(industry) => onChange({ industry })}
          options={INDUSTRY_OPTIONS}
          placeholder="Select industry"
        />
      </Field>
      <Field label="Company Size" required error={errors.size}>
        <OptionSelect
          value={value.size}
          onChange={(size) => onChange({ size })}
          options={SIZE_OPTIONS}
          placeholder="Select size"
        />
      </Field>
      <Field label={optional("Website")} error={errors.website}>
        {text("website", "acme.com", 255)}
      </Field>
      <Field label={optional("Company Phone")} error={errors.phone}>
        <PhoneInput value={value.phone} onChange={(phone) => onChange({ phone })} />
      </Field>
      <Field label="Country" required error={errors.country}>
        <CountrySelect value={value.country} onChange={(country) => onChange({ country, state: "", city: "" })} />
      </Field>
      <Field label={optional("State")}>
        <StateSelect country={value.country} value={value.state} onChange={(state) => onChange({ state, city: "" })} />
      </Field>
      <Field label={optional("City")}>
        <CitySelect
          country={value.country}
          state={value.state}
          value={value.city}
          onChange={(city) => onChange({ city })}
        />
      </Field>
      <Field label={optional("Postal Code")}>{text("postal_code", "500081", 20)}</Field>
      <Field label={optional("Address")}>{text("address", "Street and building", 255)}</Field>
      <Field label={optional("Tax ID")}>{text("tax_id", "Such as GSTIN or EIN", 40)}</Field>
    </div>
  );
};
