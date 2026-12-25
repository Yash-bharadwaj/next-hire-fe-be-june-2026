import { useState } from "react";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/useAction";
import { fieldsOf, valueText } from "@/lib/automations";
import { automationService, type Catalogue } from "@/services/automationService";
import { ValueInput } from "./ValueInput";

interface EventDialogProps {
  catalogue: Catalogue;
  /** Gets the name of the new event. */
  onSaved: (type: string) => void;
  onClose: () => void;
}

/** Makes an event of one's own: a detail of a record that changes, from and to any value or a certain one. */
export const EventDialog = ({ catalogue, onSaved, onClose }: EventDialogProps) => {
  const [module, setModule] = useState("");
  const [fieldName, setFieldName] = useState("");
  const [before, setBefore] = useState("");
  const [after, setAfter] = useState("");
  const [name, setName] = useState("");
  const { busy, run } = useAction();

  const fields = fieldsOf(catalogue, module).filter(({ type, isElsewhere }) => type !== "list" && !isElsewhere);
  const field = fields.find((known) => known.name === fieldName);
  const moduleName = catalogue.modules.find(({ key }) => key === module)?.label;
  const suggestion = field
    ? `${moduleName} ${field.label.toLowerCase()} changes${before && ` from ${valueText(before, field)}`}${after && ` to ${valueText(after, field)}`}`
    : "";

  const chooseField = (next: string) => {
    setFieldName(next);
    setBefore("");
    setAfter("");
  };

  const handleSave = async () => {
    const type = await run(
      () =>
        automationService.createEventType({
          name: name.trim() || suggestion.slice(0, 120),
          module,
          field: fieldName,
          from_value: before,
          to_value: after,
        }),
      { success: "Event added", failure: "Couldn't add the event" },
    );
    if (type) onSaved(type);
  };

  return (
    <FormDialog
      title="New event"
      description="Choose a detail to watch. The event happens each time it changes."
      confirmText="Add event"
      disabled={!field}
      busy={busy}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="About" required>
          <OptionSelect
            value={module}
            onChange={(next) => {
              setModule(next);
              chooseField("");
            }}
            options={catalogue.modules.map(({ key, label }) => ({ value: key, label }))}
            placeholder="Choose what it is about"
          />
        </Field>
        <Field label="Detail that changes" required>
          <OptionSelect
            value={fieldName}
            onChange={chooseField}
            options={fields.map(({ name: value, label }) => ({ value, label }))}
            disabled={!module}
            placeholder="Choose a detail"
          />
        </Field>
        {/* Waiting for one certain date makes no sense as an event. */}
        {field && field.type !== "date" && (
          <>
            <Field label="Value before">
              <ValueInput key={field.path} field={field} value={before} onChange={setBefore} anyLabel="Any value" />
            </Field>
            <Field label="Value after">
              <ValueInput key={field.path} field={field} value={after} onChange={setAfter} anyLabel="Any value" />
            </Field>
          </>
        )}
      </div>
      <Field label="Name" hint="Leave it empty to use the suggestion.">
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={suggestion || "Job priority changes to High"}
          maxLength={120}
        />
      </Field>
    </FormDialog>
  );
};
