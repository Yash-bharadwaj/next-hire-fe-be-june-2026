import type { ReactNode } from "react";
import { Bot, Copy, Play, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AiIsOff } from "@/components/automation/AiIsOff";
import { IconButton } from "@/components/shared/IconButton";
import { SectionCard } from "@/components/shared/SectionCard";
import { Button } from "@/components/ui/button";
import { formatTimeAgo } from "@/lib/format";
import type { FilledPlace } from "@/services/templateService";
import { AgentPopup } from "./AgentPopup";
import { AgentReportBody } from "./AgentReportBody";
import { onTab, useRecordAgents, type RecordAgents } from "./useRecordAgents";

/** Where the menu of a page leads to. */
export const AGENTS_CARD = "ai-agents";

/** A word or a number is read faster than it is copied. */
const WORTH_COPYING = 30;

const copy = async ({ name, value }: FilledPlace) => {
  try {
    await navigator.clipboard.writeText(value ?? "");
    toast.success(`${name} copied`);
  } catch {
    toast.error("Couldn't copy. Select the text instead.");
  }
};

interface RecordAgentsCardProps {
  agents: RecordAgents;
  /** The tab it stands on. */
  tab?: string;
  /** Whether agents that don't say where they belong are here. */
  isMain?: boolean;
  /** What else this page can do with an answer. */
  actionsFor?: (answer: FilledPlace) => ReactNode;
  className?: string;
}

/** The person's AI agents for this record. Each works when it is asked, and its last answer stays here. */
export const RecordAgentsCard = ({
  agents,
  tab = "overview",
  isMain = true,
  actionsFor,
  className,
}: RecordAgentsCardProps) => {
  const shown = onTab(agents, tab, isMain);
  if (!shown.length) return null;
  return (
    <div id={AGENTS_CARD} className={className}>
      <SectionCard title="AI Agents" tone="purple" contentClassName="space-y-4">
        {!agents.canAsk && <AiIsOff>No agent answers until your company has an API key.</AiIsOff>}
        {shown.map((report) => {
          const { agent, answered_at, isBusy } = report;
          return (
            <section
              key={agent.id}
              aria-label={agent.name}
              className="space-y-3 border-t pt-4 first:border-t-0 first:pt-0"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
                  <Bot aria-hidden className="mt-0.5 size-5 shrink-0 text-indigo-600" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{agent.name}</h3>
                    {agent.description && <p className="text-sm text-muted-foreground">{agent.description}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {answered_at && !isBusy && (
                    <span className="text-xs text-muted-foreground">
                      Answered {formatTimeAgo(answered_at).toLowerCase()}
                    </span>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!agents.canAsk}
                    loading={isBusy}
                    onClick={() => agents.run(agent)}
                  >
                    {!isBusy && (answered_at ? <RefreshCw /> : <Play />)}
                    {answered_at ? "Run Again" : "Run"}
                  </Button>
                </div>
              </div>
              <AgentReportBody
                report={report}
                actionsFor={(answer) => {
                  const more = actionsFor?.(answer);
                  const canCopy = (answer.value?.length ?? 0) > WORTH_COPYING;
                  if (!more && !canCopy) return null;
                  return (
                    <>
                      {more}
                      {canCopy && (
                        <IconButton label={`Copy ${answer.name}`} icon={Copy} onClick={() => void copy(answer)} />
                      )}
                    </>
                  );
                }}
              />
            </section>
          );
        })}
      </SectionCard>
    </div>
  );
};

interface AgentsOfRecordProps {
  module: string;
  recordId: string;
}

/** The same card, for a place without tabs that does nothing else with the agents. */
export const AgentsOfRecord = ({ module, recordId }: AgentsOfRecordProps) => {
  const agents = useRecordAgents(module, recordId);
  return (
    <>
      <RecordAgentsCard agents={agents} />
      <AgentPopup agents={agents} />
    </>
  );
};
