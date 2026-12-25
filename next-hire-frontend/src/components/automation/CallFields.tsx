import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Button } from "@/components/ui/button";
import { integrationUrls, type FieldInfo } from "@/lib/automations";
import { getErrorMessage } from "@/lib/errors";
import type { CallAction, CatalogueEvent, Connection } from "@/services/automationService";
import { integrationService } from "@/services/integrationService";
import { AnswerFields } from "./AnswerFields";
import { OperationInputs } from "./integrations/OperationInputs";

interface CallFieldsProps {
  action: CallAction;
  connections: Connection[];
  /** The details that its texts can hold. */
  fields: FieldInfo[];
  event?: CatalogueEvent;
  /** The details of answers that the automation already keeps. */
  takenKeys: string[];
  onChange: (action: CallAction) => void;
}

/** Which integration to use, what it does there, and with which values. */
export const CallFields = ({ action, connections, fields, event, takenKeys, onChange }: CallFieldsProps) => {
  const usable = connections.filter(({ operations }) => operations.length > 0);
  const connection = usable.find(({ id }) => id === action.connection_id);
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
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Integration"
          required
          labelAction={
            <Button asChild variant="link" size="sm" className="h-auto p-0 leading-none">
              {/* In a new tab, so that what is being written here stays. */}
              <a href={integrationUrls.list} target="_blank" rel="noopener">
                Connect one
              </a>
            </Button>
          }
        >
          <OptionSelect
            value={connection?.id ?? ""}
            onChange={(id) => {
              const chosen = usable.find((one) => one.id === id)!;
              void choose(chosen, chosen.operations.length === 1 ? chosen.operations[0].key : "");
            }}
            options={usable.map(({ id, name }) => ({ value: id, label: name }))}
            disabled={!usable.length}
            placeholder={usable.length ? "Choose one" : "Nothing is connected yet"}
          />
        </Field>
        <Field label="What to do" required>
          <OptionSelect
            value={operation?.key ?? ""}
            onChange={(key) => void choose(connection!, key)}
            options={(connection?.operations ?? []).map(({ key, name }) => ({ value: key, label: name }))}
            disabled={!connection}
            placeholder="Choose what to do"
          />
        </Field>
      </div>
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
