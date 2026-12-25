import type { ReactNode } from "react";
import { Banner } from "@/components/shared/Banner";
import { formatDateTime } from "@/lib/format";
import type { AutomationRunDetail } from "@/services/automationService";

/** How a run went and what to do now, in one or two sentences. */
export const RunOutcome = ({ run, action }: { run: AutomationRunDetail; action?: ReactNode }) => {
  const problem = run.steps.find(({ status }) => status === run.status)?.problem;
  switch (run.status) {
    case "done":
      return (
        <Banner tone="success" title={"Completed successfully"}>
          {run.steps.some(({ action, status }) => action.kind !== "webhook" || status !== "done")
            ? run.steps.every(({ status }) => status === "done")
              ? run.is_test
                ? "All actions were completed. Emails, tasks and notices were sent to you, and no records were changed."
                : "Every action was done."
              : "Some actions were left out on purpose. The path below says why."
            : run.steps.length > 1
              ? "All receivers accepted their webhook."
              : "The receiver accepted the webhook."}
        </Banner>
      );
    case "failed":
      return (
        <Banner tone="error" title={problem?.title ?? "It didn't work"} action={action}>
          <p>{problem?.advice}</p>
        </Banner>
      );
    case "retrying": {
      const next = run.steps.find(({ next_attempt_at }) => next_attempt_at)?.next_attempt_at;
      return (
        <Banner tone="warning" title={problem?.title ?? "It didn't work yet"} action={action}>
          <p>
            {next
              ? `You don't have to do anything. We will try again at ${formatDateTime(next)}.`
              : "We will try again soon."}
          </p>
        </Banner>
      );
    }
    case "to_approve":
      return (
        <Banner tone="warning" title={problem?.title ?? "This waits for your yes"}>
          <p>{problem?.advice}</p>
        </Banner>
      );
    case "skipped":
      return (
        <Banner title={problem?.title ?? "Nothing was done"}>
          <p>{problem?.advice}</p>
        </Banner>
      );
    case "not_met":
      return (
        <Banner title="Nothing was done">
          <p>The conditions were not met, so the event binding stopped there. This is not an error.</p>
        </Banner>
      );
    default: {
      const planned = run.steps.find(
        (step) => step.status === "waiting" && step.next_attempt_at && (step.action.wait || step.problem),
      );
      if (planned?.problem?.code === "paused") {
        return (
          <Banner tone="warning" title={planned.problem.title} action={action}>
            <p>{planned.problem.advice}</p>
          </Banner>
        );
      }
      return planned?.next_attempt_at ? (
        <Banner title={`Waiting until ${formatDateTime(planned.next_attempt_at)}`}>
          <p>{planned.problem?.advice ?? "The event binding was told to wait before its next action."}</p>
        </Banner>
      ) : (
        <Banner title="Working on it">This page updates by itself.</Banner>
      );
    }
  }
};
