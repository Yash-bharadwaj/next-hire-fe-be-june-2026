import { useEffect, useRef } from "react";
import { Bot, Plus, RefreshCw } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AiIsOff } from "@/components/automation/AiIsOff";
import { AnswerList } from "@/components/automation/AgentAnswers";
import { WebPages } from "@/components/automation/WebPages";
import { Banner } from "@/components/shared/Banner";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState } from "@/components/shared/States";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { templateUrls } from "@/lib/automations";
import { getErrorMessage } from "@/lib/errors";
import { formatTimeAgo } from "@/lib/format";
import { agentReportService, type AgentReport } from "@/services/agentReportService";

/** The ready-made agent for this place. */
const STARTER = "Client News";

type Loaded = Awaited<ReturnType<typeof agentReportService.list>>;

interface ReportCardProps {
  partnerId: string;
  report: AgentReport;
  canAsk: boolean;
}

/** One agent with its last answer. When that is old, the agent is asked as soon as somebody looks. */
const ReportCard = ({ partnerId, report, canAsk }: ReportCardProps) => {
  const { agent, answers, web, answered_at, problem, is_due } = report;
  const queryClient = useQueryClient();
  const asking = useMutation({
    mutationFn: () => agentReportService.ask(partnerId, agent.id),
    onSuccess: (next) =>
      queryClient.setQueryData<Loaded>(
        ["agent-reports", partnerId],
        (known) => known && { ...known, reports: known.reports.map((one) => (one.agent.id === agent.id ? next : one)) },
      ),
  });
  const { mutate, isPending, error } = asking;

  // Once for each time that the tab is opened, also when it fails.
  const wasAsked = useRef(false);
  useEffect(() => {
    if (!is_due || !canAsk || wasAsked.current) return;
    wasAsked.current = true;
    mutate();
  }, [is_due, canAsk, mutate]);

  const wrong = error ? { title: getErrorMessage(error, "Couldn't ask the agent"), advice: "" } : problem;
  return (
    <SectionCard
      title={agent.name}
      tone="blue"
      contentClassName="space-y-4"
      action={
        <div className="flex items-center gap-3">
          {answered_at && !isPending && (
            <span className="text-xs text-muted-foreground">Updated {formatTimeAgo(answered_at)}</span>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={!canAsk || isPending}
            loading={isPending}
            onClick={() => mutate()}
          >
            {!isPending && <RefreshCw />}
            Refresh
          </Button>
        </div>
      }
    >
      {isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {agent.name} is working. This takes up to a minute.
        </p>
      )}
      {!isPending && wrong && (
        <Banner tone="warning" title={wrong.title}>
          {wrong.advice && <p>{wrong.advice}</p>}
        </Banner>
      )}
      {answers.length > 0 ? (
        <AnswerList answers={answers} web={web} />
      ) : (
        isPending && <RowsSkeleton label="Waiting for the agent" />
      )}
      {answers.length > 0 && web && <WebPages web={web} />}
      {!answers.length && !isPending && !wrong && (
        <p className="text-sm text-muted-foreground">No answer yet. Choose Refresh to ask the agent.</p>
      )}
    </SectionCard>
  );
};

/** What the person's AI agents know that is new about a business partner. */
export const PartnerNews = ({ partnerId }: { partnerId: string }) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["agent-reports", partnerId],
    queryFn: () => agentReportService.list(partnerId),
  });
  if (isLoading) return <RowsSkeleton label="Loading news" />;
  if (!data) {
    return (
      <Banner
        tone="error"
        title={getErrorMessage(error, "Couldn't load the news")}
        action={
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            Try Again
          </Button>
        }
      />
    );
  }
  if (!data.reports.length) {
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
      {!data.can_use_ai && <AiIsOff />}
      {data.reports.map((report) => (
        <ReportCard key={report.agent.id} partnerId={partnerId} report={report} canAsk={data.can_use_ai} />
      ))}
    </div>
  );
};
