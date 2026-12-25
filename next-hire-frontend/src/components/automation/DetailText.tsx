import { useRef, type ReactNode } from "react";
import { Field } from "@/components/shared/Field";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toShownText, toStoredText, type FieldInfo } from "@/lib/automations";

interface DetailTextProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** The details that can be put in the text. */
  fields: FieldInfo[];
  maxLength: number;
  required?: boolean;
  placeholder?: string;
  hint?: ReactNode;
  /** For a text of several lines. */
  rows?: number;
  /** More buttons beside the label. */
  actions?: ReactNode;
}

/** A text that can hold details of the record, shown as "{Job: Title}". */
export const DetailText = ({
  label,
  value,
  onChange,
  fields,
  maxLength,
  required,
  placeholder,
  hint,
  rows,
  actions,
}: DetailTextProps) => {
  const control = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const nextCursor = useRef<number>();
  const shown = toShownText(value, fields);
  const change = (text: string) => onChange(toStoredText(text, fields));

  /** Puts the detail where the cursor was last. */
  const insert = (path: string) => {
    const detail = `{${fields.find((field) => field.path === path)?.fullLabel}}`;
    const start = control.current?.selectionStart ?? shown.length;
    const end = control.current?.selectionEnd ?? start;
    change(shown.slice(0, start) + detail + shown.slice(end));
    nextCursor.current = start + detail.length;
  };

  /** Lets the person type on after the detail, instead of going back to the list's button. */
  const typeOn = (event: Event) => {
    const cursor = nextCursor.current;
    if (cursor === undefined) return;
    event.preventDefault();
    nextCursor.current = undefined;
    control.current?.focus();
    control.current?.setSelectionRange(cursor, cursor);
  };

  const shared = {
    ref: control,
    value: shown,
    onChange: (event: { target: { value: string } }) => change(event.target.value),
    maxLength,
    placeholder,
  };
  return (
    <Field
      label={label}
      required={required}
      hint={hint}
      labelAction={
        (fields.length > 0 || actions) && (
          <div className="flex min-w-0 items-center gap-1">
            {fields.length > 0 && (
              <Combobox
                className="h-7 w-32 min-w-0 px-2 text-xs sm:w-44"
                options={fields.map(({ path, fullLabel }) => ({ value: path, label: fullLabel }))}
                onChange={insert}
                placeholder="Insert a detail"
                aria-label={`Insert a detail in ${label}`}
                searchPlaceholder="Search details..."
                disabled={!fields.length}
                listClassName="w-72"
                onCloseAutoFocus={typeOn}
              />
            )}
            {actions}
          </div>
        )
      }
    >
      {rows ? <Textarea rows={rows} {...shared} /> : <Input {...shared} />}
    </Field>
  );
};
