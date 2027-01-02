import { Bot, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AgentReportBody } from "./AgentReportBody";
import type { RecordAgents } from "./useRecordAgents";

/** The answer of an agent that was set to open in a popup. It stays on the page too. */
export const AgentPopup = ({ agents }: { agents: RecordAgents }) => {
  const report = agents.agents?.find(({ agent }) => agent.id === agents.popupId);
  if (!report) return null;
  const { agent, isBusy } = report;
  return (
    <Dialog open onOpenChange={agents.closePopup}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bot aria-hidden className="size-5 text-indigo-600" />
            {agent.name}
          </DialogTitle>
          <DialogDescription>{agent.description || "What this agent says about the record."}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <AgentReportBody report={report} />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={!agents.canAsk}
            loading={isBusy}
            onClick={() => void agents.ask(agent.id)}
          >
            {!isBusy && <RefreshCw />}
            Run Again
          </Button>
          <Button onClick={agents.closePopup}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
