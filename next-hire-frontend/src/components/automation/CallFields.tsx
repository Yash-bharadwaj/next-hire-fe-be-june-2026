import { toast } from "sonner";
import type { FieldInfo } from "@/lib/automations";
import { getErrorMessage } from "@/lib/errors";
import type { CallAction, CatalogueEvent, Connection, WebhookAction } from "@/services/automationService";
import { integrationService } from "@/services/integrationService";
import { AnswerFields } from "./AnswerFields";
import { OperationInputs } from "./integrations/OperationInputs";
import { OperationPicker } from "./integrations/OperationPicker";

interface CallFieldsProps {
  action: CallAction;
  connections: Connection[];
  /** The details that its texts can hold. */
  fields: FieldInfo[];
  event?: CatalogueEvent;
  /** The details of answers that the automation already keeps. */
  takenKeys: string[];
  /** Becomes a webhook for a system that only takes messages about events. */
  onChange: (action: CallAction | WebhookAction) => void;
}

/** Which integration to use, what it does there, and with which values. */
export const CallFields = ({ action, connections, fields, event, takenKeys, onChange }: CallFieldsProps) => {
  const connection = connections.find(({ id }) => id === action.connection_id);
  const operation = connection?.operations.find(({ key }) => key === action.operation);

  const choose = async (connection: Connection, key: string) => {
    const next = connection.operations.find((one) => one.key === key);
    const kept = Object.entries(action.values).filter(([name]) => next?.fields.some((field) => field.key === name));
    const chosen = {
      ...action,
      connection_id: connection.id,
      operation: next?.key ?? "",
      values: Object.fromEntries(kept),
    };
    onChange(chosen);
    if (!next || !event) return;
    try {
      const found = await integrationService.suggest(connection.id, next.key, event.module);
      if (Object.keys(found).length) onChange({ ...chosen, values: { ...found, ...chosen.values } });
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't link the fields by themselves"));
    }
  };

  return (
    <div className="space-y-4">
      <OperationPicker
        connections={connections}
        connectionId={action.connection_id}
        operationKey={action.operation}
        onChoose={(chosen, key) => void choose(chosen, key)}
        onEvents={({ id }) => {
          const { operation: _operation, values: _values, ...kept } = action;
          onChange({ ...kept, kind: "webhook", connection_id: id, include: [] });
        }}
      />
      {operation && (
        <>
          <OperationInputs
            operation={operation}
            values={action.values}
            onChange={(values) => onChange({ ...action, values })}
            fields={fields}
          />
          <AnswerFields action={action} onChange={onChange} takenKeys={takenKeys} known={operation.answer} />
        </>
      )}
    </div>
  );
};
