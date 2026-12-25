import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { useConnections } from "@/hooks/useAutomations";
import { integrationService } from "@/services/integrationService";
import type { FetchPlan } from "@/services/templateService";
import { OperationInputs } from "../integrations/OperationInputs";
import { OperationPicker } from "../integrations/OperationPicker";

interface SystemExampleProps {
  busy: boolean;
  /** Told the answer, and what was asked for it. */
  onText: (text: string, plan: FetchPlan) => void;
}

/** Asks a connected system for its records, to use the answer as the example. */
export const SystemExample = ({ busy, onText }: SystemExampleProps) => {
  const connections = useConnections().data ?? [];
  const [plan, setPlan] = useState<FetchPlan>({ connection_id: "", operation: "", values: {}, every: 60 });
  const asking = useAction();
  const operation = connections
    .find(({ id }) => id === plan.connection_id)
    ?.operations.find(({ key }) => key === plan.operation);

  const handleAsk = async () => {
    const text = await asking.run(
      () => integrationService.getExample(plan.connection_id, plan.operation, plan.values),
      { failure: "The system gave no example" },
    );
    if (text) onText(text, plan);
  };

  return (
    <div className="space-y-4">
      <OperationPicker
        connections={connections}
        connectionId={plan.connection_id}
        operationKey={plan.operation}
        onChoose={({ id }, key) => setPlan({ ...plan, connection_id: id, operation: key, values: {} })}
      />
      {operation && (
        <OperationInputs
          operation={operation}
          values={plan.values}
          onChange={(values) => setPlan({ ...plan, values })}
          fields={[]}
        />
      )}
      <Button variant="outline" size="sm" disabled={!operation} loading={asking.busy || busy} onClick={handleAsk}>
        Ask for its records
      </Button>
    </div>
  );
};
