import { useState } from "react";
import { Plus } from "lucide-react";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import type { FieldInfo } from "@/lib/automations";
import type { CatalogueEvent, Connection, WebhookAction } from "@/services/automationService";
import type { Template } from "@/services/templateService";
import { AnswerFields } from "./AnswerFields";
import { ConnectionDialog } from "./ConnectionDialog";
import { TemplateSelect } from "./TemplateSelect";

interface WebhookFieldsProps {
  action: WebhookAction;
  connections: Connection[];
  /** Everything the event brings along. */
  fields: FieldInfo[];
  event?: CatalogueEvent;
  templates: Template[];
  /** The details of answers that the automation already keeps. */
  takenKeys: string[];
  onChange: (action: WebhookAction) => void;
  onConnectionAdded: () => void;
}

/** Where a webhook goes, what it sends, and what to do with the answer. */
export const WebhookFields = ({
  action,
  connections,
  fields,
  event,
  templates,
  takenKeys,
  onChange,
  onConnectionAdded,
}: WebhookFieldsProps) => {
  const [adding, setAdding] = useState(false);
  const include = action.include ?? [];
  const privateFields = fields.filter(({ isPrivate }) => isPrivate);

  const toggle = (path: string, isOn: boolean) =>
    onChange({ ...action, include: isOn ? [...include, path] : include.filter((other) => other !== path) });

  return (
    <div className="space-y-4">
      <Field label="Send to" required hint={connections.length ? undefined : "Press + to add the receiving system"}>
        <div className="flex gap-2">
          <OptionSelect
            value={action.connection_id}
            onChange={(connection_id) => onChange({ ...action, connection_id })}
            options={connections.map(({ id, name }) => ({ value: id, label: name }))}
            placeholder="Choose a connection"
            disabled={!connections.length}
          />
          <IconButton
            label="New connection"
            icon={Plus}
            variant="outline"
            size="icon"
            onClick={() => setAdding(true)}
          />
        </div>
      </Field>
      <TemplateSelect
        label="What to send"
        kind="mapping"
        value={action.mapping_id}
        onChange={(mapping_id) => onChange({ ...action, mapping_id })}
        templates={templates}
        event={event}
        noneLabel="All details of the event"
        hint={action.mapping_id ? "Only the fields of this mapping are sent, under their names." : undefined}
      />
      {!action.mapping_id && privateFields.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground/80">Private details</legend>
          <p className="text-xs text-muted-foreground">Left out unless you tick them. All other details are sent.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {privateFields.map(({ path, fullLabel }) => (
              <CheckField
                key={path}
                label={fullLabel}
                checked={include.includes(path)}
                onChange={(isOn) => toggle(path, isOn)}
              />
            ))}
          </div>
        </fieldset>
      )}
      <AnswerFields action={action} onChange={onChange} takenKeys={takenKeys} />
      {adding && (
        <ConnectionDialog
          onClose={() => setAdding(false)}
          onSaved={(connection) => {
            setAdding(false);
            onChange({ ...action, connection_id: connection.id });
            onConnectionAdded();
          }}
        />
      )}
    </div>
  );
};
