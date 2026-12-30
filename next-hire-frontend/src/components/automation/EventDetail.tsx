import { RotateCw, Zap } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Fact, FactGrid } from "@/components/shared/Facts";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState, RecordError } from "@/components/shared/States";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { DetailSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useCatalogue } from "@/hooks/useAutomations";
import { automationUrls, moduleLabel, recordUrl, templateUrls } from "@/lib/automations";
import { formatDateTime, formatElapsed } from "@/lib/format";
import { happenedEventService, outputService, type HappenedEventDetail } from "@/services/automationActivityService";
import { Changes } from "./Changes";
import { CodeBox } from "./CodeBox";
import { More } from "./More";
import { stepTitle } from "./StepStation";
import { REFRESH_EVERY } from "./RefreshToggle";

const isMoving = (event?: HappenedEventDetail) =>
  !!event && (!event.number || event.status === "waiting" || event.status === "retrying");

type Run = HappenedEventDetail["runs"][number];

/** What one automation made of the event. */
const RunCard = ({ run, onChanged }: { run: Run; onChanged: () => void }) => {
  const { busy, run: act } = useAction();
  const retry = async (id: string) => {
    await act(() => outputService.retry(id), { success: "Trying again", failure: "Couldn't try again" });
    onChanged();
  };
  return (
    <SectionCard
      tone="blue"
      title={run.automation.name}
      action={
        <span className="flex gap-1">
          <StatusBadge kind="automationRun" value={run.status} />
          {run.is_test && <ToneBadge tone="purple">Manual</ToneBadge>}
        </span>
      }
      contentClassName="space-y-4"
    >
      {run.steps.length > 0 ? (
        <ul className="divide-y text-sm">
          {run.steps.map((step) => (
            <li key={step.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 first:pt-0">
              <Link to={automationUrls.output(step.id)} className="w-24 text-blue-700 hover:underline">
                Output {step.number}
              </Link>
              <span className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">
                {stepTitle(step, run.is_test)}
                {step.problem && step.status !== "done" && (
                  <span className="block text-xs text-muted-foreground">{step.problem.title}</span>
                )}
              </span>
              {step.status === "failed" && !run.is_test && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => retry(step.id)}>
                  <RotateCw />
                  Retry
                </Button>
              )}
              <StatusBadge kind="automationRun" value={step.status} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Its conditions were not met, so it did nothing.</p>
      )}
      <Button asChild variant="outline" size="sm">
        <Link to={automationUrls.run(run.id)}>View Steps</Link>
      </Button>
    </SectionCard>
  );
};

/** The page of one event: what changed, who did it, and what each automation made of it. */
export const EventDetail = ({ id }: { id: string }) => {
  const navigate = useNavigate();
  const catalogue = useCatalogue();
  const query = useApiQuery({
    key: ["automations", "event", id],
    load: () => happenedEventService.get(id),
    refreshEvery: (event) => isMoving(event) && REFRESH_EVERY,
    failureMessage: "Couldn't load this activity",
    missingShownByPage: true,
  });

  const failed = [query, catalogue].find(({ missing }) => missing);
  if (failed) {
    return (
      <RecordError
        what="activity"
        error={failed.error}
        errorStatus={failed.errorStatus}
        onRetry={() => [query, catalogue].forEach(({ refresh }) => refresh())}
        action={<Button onClick={() => navigate(automationUrls.view("events"))}>Back to Activity</Button>}
      />
    );
  }
  const event = query.data;
  if (!event || !catalogue.data) return <DetailSkeleton label="Loading the activity" />;

  const { module, event_type, runs } = event;
  const source = catalogue.data.choices.sources.find(({ key }) => key === event.source)?.label;
  const canAutomate = catalogue.data.events.some(({ type }) => type === event_type);
  return (
    <div className="space-y-4">
      <PageHeader
        title={event.number ? `Activity ${event.number}` : "New Activity"}
        description={event.event_label}
        badges={<StatusBadge kind="automationRun" value={event.status} />}
        onBack={() => navigate(automationUrls.view("events"))}
      />
      <SectionCard title="Details" contentClassName="space-y-4">
        <FactGrid>
          <Fact label={moduleLabel(catalogue.data, module)}>
            <Link to={recordUrl(module, event.record_id)} className="text-blue-700 hover:underline">
              {event.record_label ?? "Open it"}
            </Link>
          </Fact>
          <Fact label="Triggered By">{event.cause}</Fact>
          <Fact label="Source">{source}</Fact>
          <Fact label="Time">{formatDateTime(event.created_at)}</Fact>
          <Fact label="Took">{formatElapsed(event.ms)}</Fact>
          <Fact label="Outputs">{String(event.outputs)}</Fact>
        </FactGrid>
        {Object.keys(event.changes).length > 0 && (
          <Fact label="Changed">
            <Changes catalogue={catalogue.data} module={module} changes={event.changes} />
          </Fact>
        )}
        <More title="Data">
          <CodeBox label="Record at That Time">{JSON.stringify(event.snapshot, null, 2)}</CodeBox>
        </More>
      </SectionCard>
      {runs.length > 0 ? (
        runs.map((run) => <RunCard key={run.id} run={run} onChanged={query.refresh} />)
      ) : (
        <SectionCard title="Events" tone="blue">
          <EmptyState
            icon={Zap}
            title="No agent or event starts with this"
            description="So nothing was done. An AI agent starts by itself once you choose when it runs."
            action={
              canAutomate &&
              event_type && (
                <>
                  <Button asChild variant="outline" size="sm">
                    <Link to={templateUrls.list("agent")}>Open AI Workbench</Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link to={automationUrls.create({ event: event_type })}>Create Event</Link>
                  </Button>
                </>
              )
            }
          />
        </SectionCard>
      )}
    </div>
  );
};
