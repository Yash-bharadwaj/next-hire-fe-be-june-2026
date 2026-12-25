import { automationParts } from "@/lib/automations";
import type { AutomationInput, Catalogue, Connection } from "@/services/automationService";

interface AutomationSentenceProps {
  catalogue: Catalogue;
  connections: Connection[];
  automation: Pick<AutomationInput, "event_type" | "match" | "conditions" | "actions">;
}

/** An automation as one sentence. What isn't chosen yet shows as dots. */
export const AutomationSentence = ({ catalogue, connections, automation }: AutomationSentenceProps) => {
  const { event, conditions, receivers } = automationParts(catalogue, connections, automation);
  return (
    <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
      When <strong className="font-medium text-foreground">{event ?? "…"}</strong>
      {conditions && (
        <>
          {" "}
          and <strong className="font-medium text-foreground">{conditions}</strong>
        </>
      )}
      , send a webhook to <strong className="font-medium text-foreground">{receivers || "…"}</strong>.
    </p>
  );
};
