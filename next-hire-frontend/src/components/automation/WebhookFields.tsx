import { useState } from "react";
import { Plus } from "lucide-react";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { connectionLabel, type FieldInfo } from "@/lib/automations";
import type { CatalogueEvent, Connection, WebhookAction } from "@/services/automationService";
import type { Template } from "@/services/templateService";
import { AnswerFields } from "./AnswerFields";
import { ConnectionDialog } from "./ConnectionDialog";
import { PrivateDetails } from "./PrivateDetails";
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
  connections: all,
  fields,
  event,
  templates,
  takenKeys,
  onChange,
  onConnectionAdded,
}: WebhookFieldsProps) => {
  const connections = all.filter(({ takes_events }) => takes_events);
  const [adding, setAdding] = useState(false);

  return (
    <div className="space-y-4">
      <Field label="Send To" required hint={connections.length ? undefined : "Press + to add the receiving system"}>
        <div className="flex gap-2">
          <OptionSelect
            value={action.connection_id}
            onChange={(connection_id) => onChange({ ...action, connection_id })}
            options={connections.map((one) => ({ value: one.id, label: connectionLabel(one) }))}
            placeholder="Choose a connection"
            disabled={!connections.length}
          />
          <IconButton
            label="Add Connection"
            icon={Plus}
            variant="outline"
            size="icon"
            onClick={() => setAdding(true)}
          />
        </div>
      </Field>
      <TemplateSelect
        label="What to Send"
        kind="mapping"
        value={action.mapping_id}
        onChange={(mapping_id) => onChange({ ...action, mapping_id })}
        templates={templates}
        event={event}
        noneLabel="All Details of the Record"
        hint={action.mapping_id ? "Only the fields of this mapping are sent, under their names." : undefined}
      />
      {!action.mapping_id && (
        <PrivateDetails
          fields={fields}
          include={action.include ?? []}
          onChange={(include) => onChange({ ...action, include })}
          others="All other details are sent."
        />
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
