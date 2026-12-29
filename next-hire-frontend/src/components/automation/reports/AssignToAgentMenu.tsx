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
import { onRequest, type RecordAgents } from "./useRecordAgents";

interface AssignToAgentMenuProps {
  agents: RecordAgents;
  /** Brings the card with the answers in view, such as by opening its tab. */
  onChosen: () => void;
}

/** In the Actions menu of a record: gives it to one of the person's agents, whose answer comes on the page. */
export const AssignToAgentMenu = ({ agents, onChosen }: AssignToAgentMenuProps) => {
  const { may } = useAccess();
  const navigate = useNavigate();
  const shown = onRequest(agents);
  if (!may("automation.use")) return null;

  const choose = (agentId: string) => {
    void agents.ask(agentId);
    onChosen();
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
        {shown.map(({ agent, isBusy }) => (
          <DropdownMenuItem key={agent.id} disabled={isBusy || !agents.canAsk} onClick={() => choose(agent.id)}>
            <Bot />
            <span className="truncate">{agent.name}</span>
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
