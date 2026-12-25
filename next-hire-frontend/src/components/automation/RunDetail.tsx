import { RotateCw } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { RecordError } from "@/components/shared/States";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { DetailSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useCatalogue } from "@/hooks/useAutomations";
import { isAllowed } from "@/lib/access";
import { automationUrls } from "@/lib/automations";
import { automationService, type AutomationRunDetail } from "@/services/automationService";
import { RunOutcome } from "./RunOutcome";
import { RunPath } from "./RunPath";

const SOON = 60_000;

/** A run that isn't finished changes by itself, so its page looks again after this many milliseconds. */
const lookAgain = (run?: AutomationRunDetail) => {
  if (run?.status !== "waiting" && run?.status !== "retrying") return false;
  const isSoon = run.steps.some(
    ({ status, next_attempt_at }) =>
      (status === "waiting" || status === "retrying") &&
      next_attempt_at &&
      Date.parse(next_attempt_at) < Date.now() + SOON,
  );
  return isSoon ? 2_000 : 30_000;
};

/** The page of one run: how it went, why, and what to do about it. */
export const RunDetail = ({ id }: { id: string }) => {
  const navigate = useNavigate();
  const { busy, run: act } = useAction();
  const catalogue = useCatalogue();
  const query = useApiQuery({
    key: ["automations", "run", id],
    load: () => automationService.getRun(id),
    refreshEvery: lookAgain,
    failureMessage: "Couldn't load this activity",
    missingShownByPage: true,
  });
  const run = query.data;

  const failed = [query, catalogue].find(({ missing }) => missing);
  if (failed) {
    return (
      <RecordError
        what="activity"
        error={failed.error}
        errorStatus={failed.errorStatus}
        onRetry={() => [query, catalogue].forEach(({ refresh }) => refresh())}
        action={<Button onClick={() => navigate(automationUrls.view("events"))}>Back to events</Button>}
      />
    );
  }
  if (!run || !catalogue.data) return <DetailSkeleton label="Loading activity" />;

  const handleRetry = async () => {
    const messages = { success: "Trying again", failure: "Couldn't try again" };
    if (await act(() => automationService.retry(id), messages)) query.refresh();
  };

  const { event } = run;
  const mayRetry = !run.is_test && isAllowed(run, "automation.manageRun");
  return (
    <div className="space-y-4">
      <PageHeader
        title={run.automation?.name ?? run.event_label}
        description={`${event?.number ? `Event ${event.number}: ` : ""}${run.event_label}, ${run.record_label}`}
        badges={
          <>
            <StatusBadge kind="automationRun" value={run.status} />
            {run.is_test && <ToneBadge tone="purple">Manual</ToneBadge>}
          </>
        }
        onBack={() => navigate(event ? automationUrls.event(event.id) : automationUrls.view("events"))}
        actions={
          run.automation && (
            <Button asChild variant="outline">
              <Link to={automationUrls.edit(run.automation.id)}>Open event binding</Link>
            </Button>
          )
        }
      />
      <RunOutcome
        run={run}
        action={
          mayRetry && (
            <Button size="sm" variant="outline" loading={busy} onClick={handleRetry}>
              {!busy && <RotateCw />}
              Retry now
            </Button>
          )
        }
      />
      <SectionCard title="What happened" tone="blue">
        <RunPath run={run} catalogue={catalogue.data} onDecided={query.refresh} />
      </SectionCard>
    </div>
  );
};
