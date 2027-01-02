import { useEffect, useRef } from "react";
import { Bot, RefreshCw } from "lucide-react";
import { AiIsOff } from "@/components/automation/AiIsOff";
import { AgentReportBody } from "@/components/automation/reports/AgentReportBody";
import type { RecordAgent, RecordAgents } from "@/components/automation/reports/useRecordAgents";
import { Banner } from "@/components/shared/Banner";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState } from "@/components/shared/States";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/errors";
import { useAction } from "@/hooks/useAction";
import { formatTimeAgo } from "@/lib/format";
import { templateService } from "@/services/templateService";

/** The place of these agents, and the ready-made one for it. */
const PLACE = "whats_new";
const STARTER = "Client News";

interface ReportCardProps {
  report: RecordAgent;
  canAsk: boolean;
  onAsk: (agentId: string) => Promise<void>;
}

/** One agent with its last answer. When that is old, the agent is asked as soon as somebody looks. */
const ReportCard = ({ report, canAsk, onAsk }: ReportCardProps) => {
  const { agent, answers, answered_at, is_due, isBusy, problem, failure } = report;

  // Once for each time that the tab is opened, also when it fails.
  const wasAsked = useRef(false);
  useEffect(() => {
    if (!is_due || !canAsk || wasAsked.current) return;
    wasAsked.current = true;
    void onAsk(agent.id);
  }, [is_due, canAsk, onAsk, agent.id]);

  return (
    <SectionCard
      title={agent.name}
      tone="blue"
      contentClassName="space-y-4"
      action={
        <div className="flex items-center gap-3">
          {answered_at && !isBusy && (
            <span className="text-xs text-muted-foreground">Updated {formatTimeAgo(answered_at).toLowerCase()}</span>
          )}
          <Button size="sm" variant="outline" disabled={!canAsk} loading={isBusy} onClick={() => void onAsk(agent.id)}>
            {!isBusy && <RefreshCw />}
            Refresh
          </Button>
        </div>
      }
    >
      <AgentReportBody report={report} />
      {!answers.length && !isBusy && !problem && !failure && (
        <p className="text-sm text-muted-foreground">No answer yet. Choose Refresh to ask the agent.</p>
      )}
    </SectionCard>
  );
};

/** Makes sure that the person has an agent for the news: one that they turned off, or else the ready-made one. */
const startNewsAgent = async () => {
  const { templates, starters } = await templateService.list();
  const own = templates.find(({ kind, content }) => kind === "agent" && content.shown_in === PLACE);
  if (own) return templateService.switch(own.id, true);
  const starter = starters.find(({ name, kind }) => kind === "agent" && name === STARTER);
  if (!starter) throw new Error("The news agent is not available");
  const { kind, name, module, title, content } = starter;
  return templateService.create({ kind, name, module, title, content });
};

/** What the person's AI agents know that is new about a business partner. */
export const PartnerNews = ({ agents: all }: { agents: RecordAgents }) => {
  const { agents, canAsk, ask, loading, error, retry } = all;
  const starting = useAction();
  // Once it is there, its card asks it at once.
  const handleStart = async () => {
    if (await starting.runAndConfirm(startNewsAgent, { failure: "Couldn't get the news" })) await retry();
  };
  if (loading) return <RowsSkeleton label="Loading news" />;
  if (error && !agents) {
    return (
      <Banner
        tone="error"
        title={getErrorMessage(error, "Couldn't load the news")}
        action={
          <Button size="sm" variant="outline" onClick={() => void retry()}>
            Try Again
          </Button>
        }
      />
    );
  }
  const news = agents?.filter(({ agent }) => agent.shown_in === PLACE) ?? [];
  if (!news.length) {
    return (
      <SectionCard title="News" tone="blue" contentClassName="space-y-4">
        {!canAsk && <AiIsOff>No agent answers until your company has an API key.</AiIsOff>}
        <EmptyState
          compact
          icon={Bot}
          title="No news yet"
          description="An AI agent looks for the latest news about this business partner and shows it here."
          action={
            <Button
              size="sm"
              className="mt-3"
              disabled={!canAsk}
              loading={starting.busy}
              onClick={() => void handleStart()}
            >
              {!starting.busy && <Bot />}
              Get the News
            </Button>
          }
        />
      </SectionCard>
    );
  }
  return (
    <div className="space-y-4">
      {!canAsk && <AiIsOff>No agent answers until your company has an API key.</AiIsOff>}
      {news.map((report) => (
        <ReportCard key={report.agent.id} report={report} canAsk={canAsk} onAsk={ask} />
      ))}
    </div>
  );
};
