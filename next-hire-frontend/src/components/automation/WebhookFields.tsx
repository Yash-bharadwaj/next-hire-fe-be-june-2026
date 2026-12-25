import { useState } from "react";
import { Plus } from "lucide-react";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import type { FieldInfo } from "@/lib/automations";
import type { Connection, WebhookAction } from "@/services/automationService";
import { ConnectionDialog } from "./ConnectionDialog";

interface WebhookFieldsProps {
  action: WebhookAction;
  connections: Connection[];
  /** Everything the event brings along. */
  fields: FieldInfo[];
  onChange: (action: WebhookAction) => void;
  onConnectionAdded: () => void;
}

/** Where a webhook goes, and which personal details go with it. */
export const WebhookFields = ({ action, connections, fields, onChange, onConnectionAdded }: WebhookFieldsProps) => {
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
      {privateFields.length > 0 && (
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
