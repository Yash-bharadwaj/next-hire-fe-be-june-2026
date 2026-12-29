import { useEffect, useRef } from "react";
import { Bot, Plus, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { AiIsOff } from "@/components/automation/AiIsOff";
import { AgentReportBody } from "@/components/automation/reports/AgentReportBody";
import { useRecordAgents, type RecordAgent } from "@/components/automation/reports/useRecordAgents";
import { Banner } from "@/components/shared/Banner";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState } from "@/components/shared/States";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { templateUrls } from "@/lib/automations";
import { getErrorMessage } from "@/lib/errors";
import { formatTimeAgo } from "@/lib/format";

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

/** What the person's AI agents know that is new about a business partner. */
export const PartnerNews = ({ partnerId }: { partnerId: string }) => {
  const { agents, canAsk, ask, loading, error, retry } = useRecordAgents("client", partnerId);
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
      <SectionCard title="News" tone="blue">
        <EmptyState
          compact
          icon={Bot}
          title="No AI agent looks for news yet"
          description="Create one, and it shows the latest news about each business partner here."
          action={
            <Button size="sm" className="mt-3" asChild>
              <Link to={templateUrls.create("agent", { starter: STARTER })}>
                <Plus />
                Create News Agent
              </Link>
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
