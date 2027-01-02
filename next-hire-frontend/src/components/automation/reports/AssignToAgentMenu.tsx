import { Bot, Settings } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { useAccess } from "@/hooks/useAccess";
import { templateUrls } from "@/lib/automations";
import { AGENTS_CARD } from "./RecordAgentsCard";
import type { RecordAgent, RecordAgents } from "./useRecordAgents";

interface AssignToAgentMenuProps {
  agents: RecordAgents;
  /** Opens the tab that the agent answers on. Without a name it is the usual one. */
  onChosen: (tab?: string) => void;
}

/** The tabs of the agents that keep a part of the page up to date. */
const PLACES: Record<string, string> = { whats_new: "whats-new" };

/** In the Actions menu of a record: gives it to one of the person's agents, whose answer comes on the page. */
export const AssignToAgentMenu = ({ agents, onChosen }: AssignToAgentMenuProps) => {
  const { may } = useAccess();
  const navigate = useNavigate();
  const shown = agents.agents ?? [];
  if (!may("automation.use")) return null;

  const choose = ({ agent }: RecordAgent) => {
    agents.run(agent);
    // The popup shows the answer where the person is.
    if (agent.popup) return;
    onChosen((agent.shown_in && PLACES[agent.shown_in]) ?? agent.section ?? undefined);
    // Once the tab is open and the menu is closed.
    setTimeout(
      () => document.getElementById(AGENTS_CARD)?.scrollIntoView({ behavior: "smooth", block: "center" }),
      150,
    );
  };

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className="gap-2">
        <Bot className="size-4" />
        Assign to AI Agent
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-w-72">
        {shown.map((report) => (
          <DropdownMenuItem
            key={report.agent.id}
            disabled={report.isBusy || !agents.canAsk}
            onClick={() => choose(report)}
          >
            <Bot />
            <span className="truncate">{report.agent.name}</span>
          </DropdownMenuItem>
        ))}
        {!shown.length && (
          <DropdownMenuLabel className="font-normal text-muted-foreground">
            No agent for this is on yet
          </DropdownMenuLabel>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate(templateUrls.list("agent"))}>
          <Settings />
          Open AI Workbench
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
};
