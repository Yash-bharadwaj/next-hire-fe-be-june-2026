import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Button } from "@/components/ui/button";
import { connectionLabel, integrationUrls } from "@/lib/automations";
import type { Connection } from "@/services/automationService";

interface OperationPickerProps {
  connections: Connection[];
  connectionId: string;
  operationKey: string;
  /** The chosen integration, with the key of what to do there. Empty while that is open. */
  onChoose: (connection: Connection, operationKey: string) => void;
  /** Offers those too that only take messages about events, such as Make. Told when one is chosen. */
  onEvents?: (connection: Connection) => void;
}

/** Which integration to use, and what to do there. */
export const OperationPicker = ({
  connections,
  connectionId,
  operationKey,
  onChoose,
  onEvents,
}: OperationPickerProps) => {
  const usable = connections.filter(
    ({ operations, takes_events }) => operations.length > 0 || (onEvents && takes_events),
  );
  const connection = usable.find(({ id }) => id === connectionId);
  const operation = connection?.operations.find(({ key }) => key === operationKey);
  return (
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
            if (!chosen.operations.length) onEvents?.(chosen);
            else onChoose(chosen, chosen.operations.length === 1 ? chosen.operations[0].key : "");
          }}
          options={usable.map((one) => ({ value: one.id, label: connectionLabel(one) }))}
          disabled={!usable.length}
          placeholder={usable.length ? "Choose one" : "Nothing is connected yet"}
        />
      </Field>
      <Field label="What to do" required>
        <OptionSelect
          value={operation?.key ?? ""}
          onChange={(key) => onChoose(connection!, key)}
          options={(connection?.operations ?? []).map(({ key, name }) => ({ value: key, label: name }))}
          disabled={!connection}
          placeholder="Choose what to do"
        />
      </Field>
    </div>
  );
};
