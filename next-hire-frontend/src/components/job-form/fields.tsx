import type { ReactNode } from "react";
import { Controller, useFormContext, type ControllerRenderProps } from "react-hook-form";
import type { FieldOf, JobForm } from "@/components/job-form/jobForm";
import { DatePicker } from "@/components/shared/DatePicker";
import { Field } from "@/components/shared/Field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

interface JobFieldProps<Name extends keyof JobForm> {
  name: Name;
  label: string;
  required?: boolean;
  hint?: ReactNode;
}

interface CustomFieldProps<Name extends keyof JobForm> extends JobFieldProps<Name> {
  children: (field: ControllerRenderProps<JobForm, Name>) => ReactNode;
}

/** Joins any control to one value of the job form, with its label and error. */
export const JobField = <Name extends keyof JobForm>({ name, children, ...props }: CustomFieldProps<Name>) => {
  const { control, trigger, formState } = useFormContext<JobForm>();
  const wrong = Object.keys(formState.errors) as (keyof JobForm)[];
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field {...props} error={fieldState.error?.message}>
          {children({
            ...field,
            // A message goes away as soon as what it is about is put right, also in another field.
            onChange: (value: unknown) => {
              field.onChange(value);
              if (wrong.length > 0) void trigger(wrong);
            },
          })}
        </Field>
      )}
    />
  );
};

interface TextFieldProps extends JobFieldProps<FieldOf<string>> {
  placeholder?: string;
  type?: "text" | "number";
  multiline?: boolean;
  /** Hears what is in it when somebody goes on to something else. */
  onLeave?: (value: string) => void;
}

export const TextField = ({ placeholder, type = "text", multiline, onLeave, ...props }: TextFieldProps) => (
  <JobField {...props}>
    {(field) =>
      multiline ? (
        <Textarea {...field} placeholder={placeholder} className="min-h-[120px]" />
      ) : (
        <Input
          {...field}
          onBlur={({ target }) => {
            field.onBlur();
            onLeave?.(target.value);
          }}
          type={type}
          min={type === "number" ? 0 : undefined}
          placeholder={placeholder}
          autoComplete="off"
        />
      )
    }
  </JobField>
);

export const DateField = (props: JobFieldProps<FieldOf<string>>) => (
  <JobField {...props}>{(field) => <DatePicker {...field} />}</JobField>
);

export interface Option {
  value: string;
  label: string;
}

interface SelectFieldProps extends JobFieldProps<FieldOf<string>> {
  options: Option[];
  placeholder: string;
  disabled?: boolean;
  /** Adds a "None" entry, so that a choice can be taken back. */
  clearable?: boolean;
  /** More entries after the options, with what happens when one is chosen. */
  children?: ReactNode;
  onSelect?: (value: string) => boolean;
  /** Hears what somebody chose, after the form has it. */
  onChosen?: (value: string) => void;
}

const NONE = "none";

export const SelectField = ({
  options,
  placeholder,
  disabled,
  clearable,
  children,
  onSelect,
  onChosen,
  ...props
}: SelectFieldProps) => (
  <JobField {...props}>
    {(field) => (
      <Select
        value={field.value}
        disabled={disabled}
        onValueChange={(value) => {
          if (onSelect?.(value)) return;
          const chosen = value === NONE ? "" : value;
          field.onChange(chosen);
          onChosen?.(chosen);
        }}
      >
        <SelectTrigger ref={field.ref} onBlur={field.onBlur}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {clearable && field.value && <SelectItem value={NONE}>None</SelectItem>}
          {options.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
          {children}
        </SelectContent>
      </Select>
    )}
  </JobField>
);

export const SwitchField = ({
  name,
  label,
  hint,
  disabled,
}: JobFieldProps<FieldOf<boolean>> & { disabled?: boolean }) => {
  const { control } = useFormContext<JobForm>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
          <div className="space-y-0.5">
            <Label htmlFor={name} className="text-foreground/80">
              {label}
            </Label>
            <p className="text-sm text-muted-foreground">{hint}</p>
          </div>
          <Switch id={name} checked={field.value} onCheckedChange={field.onChange} disabled={disabled} />
        </div>
      )}
    />
  );
};
