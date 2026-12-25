import { useTeamMembers } from "@/hooks/useTeamMembers";
import { automationParts } from "@/lib/automations";
import type { AutomationInput, Catalogue, Connection } from "@/services/automationService";

interface AutomationSentenceProps {
  catalogue: Catalogue;
  connections: Connection[];
  automation: Pick<AutomationInput, "event_type" | "timing" | "match" | "conditions" | "actions">;
}

const Part = ({ children }: { children: string }) => (
  <strong className="font-medium text-foreground">{children}</strong>
);

/** An automation as one sentence. What isn't chosen yet shows as dots. */
export const AutomationSentence = ({ catalogue, connections, automation }: AutomationSentenceProps) => {
  const team = useTeamMembers();
  const { event, isMoment, conditions, actions } = automationParts(catalogue, { connections, team }, automation);
  if (!event && !actions) {
    return (
      <p className="text-sm text-muted-foreground">Choose a trigger and an action. The event is described here.</p>
    );
  }
  return (
    <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
      {!isMoment && "When "}
      <Part>{event ?? "…"}</Part>
      {conditions && (
        <>
          {isMoment ? ", if " : " and "}
          <Part>{conditions}</Part>
        </>
      )}
      , <Part>{actions || "…"}</Part>.
    </p>
  );
};
