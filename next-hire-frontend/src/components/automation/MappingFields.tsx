import { useState } from "react";
import { ClipboardPaste, Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { IconButton } from "@/components/shared/IconButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { recordFields } from "@/lib/automations";
import { removeAt, replaceAt } from "@/lib/lists";
import { fieldsFromExample } from "@/lib/templates";
import type { Catalogue } from "@/services/automationService";
import type { MappingField } from "@/services/templateService";
import { DetailText } from "./DetailText";

const MAX_FIELDS = 60;

interface ExampleDialogProps {
  catalogue: Catalogue;
  module: string;
  onRead: (fields: MappingField[]) => void;
  onClose: () => void;
}

/** Reads the names from an example that the receiving system gives, so that nobody has to type them. */
const ExampleDialog = ({ catalogue, module, onRead, onClose }: ExampleDialogProps) => {
  const [example, setExample] = useState("");
  const fields = fieldsFromExample(example, catalogue, module);
  const isTooLong = !!fields && fields.length > MAX_FIELDS;
  const problem = isTooLong
    ? `A mapping can have up to ${MAX_FIELDS} fields. This has ${fields.length}.`
    : "This isn't valid JSON with names in it.";
  return (
    <FormDialog
      title="Use an example"
      description="Paste an example of what the other system expects. Its names become the fields, and we fill in the details we recognise."
      confirmText="Use these names"
      disabled={!fields || isTooLong}
      onConfirm={() => fields && onRead(fields)}
      onClose={onClose}
    >
      <Field
        label="Example (JSON)"
        required
        error={example.trim() && (!fields || isTooLong) ? problem : undefined}
        hint={
          fields && `${fields.length} field${fields.length === 1 ? "" : "s"} found. They replace the ones you have.`
        }
      >
        <Textarea
          rows={10}
          className="font-mono text-xs"
          value={example}
          onChange={({ target }) => setExample(target.value)}
          placeholder={'{ "employee": { "first_name": "Asha" } }'}
        />
      </Field>
    </FormDialog>
  );
};

interface MappingFieldsProps {
  fields: MappingField[];
  /** What the mapping is about. */
  module: string;
  catalogue: Catalogue;
  onChange: (fields: MappingField[]) => void;
}

/** The names another system expects, each with our detail that goes there. */
export const MappingFields = ({ fields, module, catalogue, onChange }: MappingFieldsProps) => {
  const [readingExample, setReadingExample] = useState(false);
  const details = recordFields(catalogue, module);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        A dot puts a field inside another: &quot;employee.name&quot; is the name inside the employee.
      </p>
      {fields.map((field, index) => {
        const change = (changes: Partial<MappingField>) => onChange(replaceAt(fields, index, { ...field, ...changes }));
        return (
          <div key={index} className="flex items-end gap-2">
            <div className="grid min-w-0 flex-1 items-end gap-3 sm:grid-cols-2">
              <Field label="Their name" required>
                <Input
                  value={field.name}
                  onChange={({ target }) => change({ name: target.value })}
                  maxLength={120}
                  placeholder="employee.first_name"
                  spellCheck={false}
                />
              </Field>
              <DetailText
                label="Value"
                required
                value={field.text}
                onChange={(text) => change({ text })}
                fields={details}
                maxLength={1000}
              />
            </div>
            <IconButton
              label="Remove field"
              icon={Trash2}
              size="icon"
              danger
              onClick={() => onChange(removeAt(fields, index))}
            />
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={fields.length >= MAX_FIELDS}
          onClick={() => onChange([...fields, { name: "", text: "" }])}
        >
          <Plus />
          Add field
        </Button>
        <Button variant="outline" size="sm" disabled={!module} onClick={() => setReadingExample(true)}>
          <ClipboardPaste />
          Use an example
        </Button>
      </div>
      {readingExample && (
        <ExampleDialog
          catalogue={catalogue}
          module={module}
          onRead={(read) => {
            setReadingExample(false);
            onChange(read);
          }}
          onClose={() => setReadingExample(false)}
        />
      )}
    </div>
  );
};
