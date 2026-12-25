import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { exampleBody, keyOf, labelFor, withPath } from "@/lib/curl";
import { removeAt, replaceAt } from "@/lib/lists";
import type { FieldKind, FieldPlace, Method, Operation, OperationField } from "@/services/connectionTypes";
import { CodeBox } from "../CodeBox";
import { More } from "../More";

const METHODS: { value: Method; label: string }[] = [
  { value: "GET", label: "Read (GET)" },
  { value: "POST", label: "Create or Send (POST)" },
  { value: "PUT", label: "Replace (PUT)" },
  { value: "PATCH", label: "Change (PATCH)" },
  { value: "DELETE", label: "Delete (DELETE)" },
];

const PLACES: { value: FieldPlace; label: string }[] = [
  { value: "body", label: "Request Body" },
  { value: "query", label: "URL" },
  { value: "header", label: "Header" },
];

const KINDS: { value: FieldKind; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "yes_no", label: "Yes or No" },
  { value: "date", label: "Date" },
  { value: "list", label: "List" },
];

const FORMATS: { value: "json" | "form"; label: string }[] = [
  { value: "json", label: "JSON" },
  { value: "form", label: "Form" },
];

/** A fixed value as people type it. Text that would be a number, a list or the like in JSON gets quotes. */
const showValue = (value: unknown) => {
  if (typeof value !== "string") return JSON.stringify(value);
  return /^(true|false|null|-?\d+(\.\d+)?|[[{"].*)$/s.test(value) ? JSON.stringify(value) : value;
};
const readValue = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const FixedValue = ({ value, onChange }: { value: unknown; onChange: (value: unknown) => void }) => {
  // Kept as it was typed, because half a list is not a list yet.
  const [text, setText] = useState(showValue(value));
  if (JSON.stringify(readValue(text)) !== JSON.stringify(value)) setText(showValue(value));
  return (
    <Field label="Fixed Value">
      <Input
        value={text}
        onChange={({ target }) => {
          setText(target.value);
          onChange(readValue(target.value));
        }}
        spellCheck={false}
      />
    </Field>
  );
};

const FieldRow = ({
  field,
  isReading,
  onChange,
  onRemove,
}: {
  field: OperationField;
  isReading: boolean;
  onChange: (field: OperationField) => void;
  onRemove: () => void;
}) => {
  const { in: place, name, value, label = "", type = "text", required } = field;
  const isFixed = value !== undefined;
  const rename = (changes: Partial<Pick<OperationField, "in" | "name">>) => {
    const next = { ...field, ...changes };
    const isOwnLabel = !!label && label !== (name && labelFor(name));
    onChange({
      ...next,
      key: keyOf(next.in, next.name),
      ...(!isFixed && next.name && !isOwnLabel && { label: labelFor(next.name) }),
      // Only a fixed value can be in a header.
      ...(next.in === "header" && !isFixed && { value: "" }),
    });
  };
  return (
    <li className="flex items-start gap-2 rounded-lg border p-3">
      <div className="min-w-0 flex-1 space-y-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem] xl:grid-cols-[minmax(0,1fr)_10rem_minmax(0,1fr)_9rem]">
          <Field label="Name in the System" required>
            <Input
              value={name}
              onChange={({ target }) => rename({ name: target.value })}
              disabled={place === "path"}
              maxLength={200}
              placeholder={place === "header" ? "X-Version" : "employee.first_name"}
              spellCheck={false}
            />
          </Field>
          <Field label="Location">
            {place === "path" ? (
              <div className="flex h-10 items-center">
                <ToneBadge tone="blue">In the path</ToneBadge>
              </div>
            ) : (
              <OptionSelect
                value={place}
                onChange={(next) => rename({ in: next })}
                options={PLACES.filter((one) => one.value !== "body" || !isReading)}
              />
            )}
          </Field>
          {place === "header" ? (
            // Always text, also when it looks like a number.
            <Field label="Fixed Value">
              <Input
                value={String(value ?? "")}
                onChange={({ target }) => onChange({ ...field, value: target.value })}
                spellCheck={false}
              />
            </Field>
          ) : isFixed ? (
            <FixedValue value={value} onChange={(next) => onChange({ ...field, value: next })} />
          ) : (
            <>
              <Field label="Label" required>
                <Input
                  value={label}
                  onChange={({ target }) => onChange({ ...field, label: target.value })}
                  maxLength={80}
                />
              </Field>
              <Field label="Kind">
                <OptionSelect value={type} onChange={(next) => onChange({ ...field, type: next })} options={KINDS} />
              </Field>
            </>
          )}
        </div>
        {(place === "body" || place === "query") && (
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <CheckField
              label="Each event fills it in"
              checked={!isFixed}
              onChange={(isInput) => onChange({ ...field, value: isInput ? undefined : "", required: undefined })}
            />
            {!isFixed && (
              <CheckField
                label="Can't be empty"
                checked={!!required}
                onChange={(isOn) => onChange({ ...field, required: isOn || undefined })}
              />
            )}
          </div>
        )}
      </div>
      {place !== "path" && <IconButton label="Remove Field" icon={Trash2} danger onClick={onRemove} />}
    </li>
  );
};

interface OperationFormProps {
  operation: Operation;
  onChange: (operation: Operation) => void;
}

/** One thing that the system can do: what is called, and which values go along. */
export const OperationForm = ({ operation, onChange }: OperationFormProps) => {
  const { name, method, path, format, fields } = operation;
  const change = (changes: Partial<Operation>) => onChange({ ...operation, ...changes });
  const setFields = (next: OperationField[]) => change({ fields: next });
  const isReading = method === "GET";
  const hasBody = fields.some((field) => field.in === "body");
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" required hint="This is what you choose in an event.">
          <Input
            value={name}
            onChange={({ target }) => change({ name: target.value })}
            maxLength={80}
            placeholder="Create an employee"
          />
        </Field>
        <Field label="How" required>
          <OptionSelect
            value={method}
            onChange={(next) =>
              change({
                method: next,
                // Something that only reads has no message.
                ...(next === "GET" && { fields: fields.filter((field) => field.in !== "body"), format: undefined }),
              })
            }
            options={METHODS}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
        <Field label="Path" hint="What comes after the address of the system. Put a part that changes in braces.">
          <Input
            value={path}
            onChange={({ target }) => onChange(withPath(operation, target.value))}
            placeholder="/employees/{id}"
            maxLength={500}
            spellCheck={false}
          />
        </Field>
        {hasBody && (
          <Field label="Format">
            <OptionSelect
              value={format ?? "json"}
              onChange={(next) => change({ format: next === "form" ? "form" : undefined })}
              options={FORMATS}
            />
          </Field>
        )}
      </div>
      <div className="space-y-2">
        <h4 className="text-sm font-medium text-foreground/80">Fields</h4>
        {fields.length > 0 && (
          <ul className="space-y-2">
            {fields.map((field, index) => (
              <FieldRow
                key={index}
                field={field}
                isReading={isReading}
                onChange={(next) => setFields(replaceAt(fields, index, next))}
                onRemove={() => setFields(removeAt(fields, index))}
              />
            ))}
          </ul>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const place = isReading ? "query" : "body";
            setFields([...fields, { key: "", in: place, name: "", label: "", type: "text" }]);
          }}
        >
          <Plus />
          Add Field
        </Button>
      </div>
      {hasBody && format !== "form" && (
        <More title="Request Preview">
          <CodeBox label="Values in braces are filled in by the event">{exampleBody(fields)}</CodeBox>
        </More>
      )}
    </div>
  );
};
