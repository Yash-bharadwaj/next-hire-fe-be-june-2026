import type { ReactNode } from "react";
import { Check, ChevronRight, Clock, Minus, RotateCw, X, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { automationUrls, capitalize, conditionText, findField, timedText, valueText } from "@/lib/automations";
import { formatDateTime } from "@/lib/format";
import { TONE_CLASSES, type Tone } from "@/lib/status";
import { cn } from "@/lib/utils";
import type { AutomationRunDetail, Catalogue, CatalogueEvent, RunStatus, RunStep } from "@/services/automationService";

const MARKS: Record<RunStatus, { icon: LucideIcon; tone: Tone; text: string }> = {
  done: { icon: Check, tone: "green", text: "Done" },
  failed: { icon: X, tone: "red", text: "Failed" },
  retrying: { icon: RotateCw, tone: "yellow", text: "Trying again" },
  waiting: { icon: Clock, tone: "blue", text: "Waiting" },
  not_met: { icon: Minus, tone: "gray", text: "Not met" },
};

interface StationProps {
  state: RunStatus;
  title: ReactNode;
  at?: string | null;
  children?: ReactNode;
}

/** One stop on the way, with a mark that says how it went. */
const Station = ({ state, title, at, children }: StationProps) => {
  const { icon: Icon, tone, text } = MARKS[state];
  return (
    <li className="group flex gap-3">
      <div className="flex w-8 shrink-0 flex-col items-center">
        <span className={cn("flex size-8 items-center justify-center rounded-full border", TONE_CLASSES[tone])}>
          <Icon className="size-4" aria-hidden />
          <span className="sr-only">{text}</span>
        </span>
        <span className="mt-1 min-h-4 w-0.5 flex-1 bg-border group-last:hidden" />
      </div>
      <div className="min-w-0 flex-1 space-y-2 pb-6 pt-1 group-last:pb-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          {at && (
            <time dateTime={at} className="text-xs text-muted-foreground">
              {formatDateTime(at)}
            </time>
          )}
        </div>
        {children}
      </div>
    </li>
  );
};

const prettyJson = (text: string) => {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
};

const Code = ({ label, children }: { label: string; children: string }) => (
  <div className="space-y-1">
    <p className="text-xs font-medium text-muted-foreground">{label}</p>
    <pre
      tabIndex={0}
      className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border bg-surface p-3 text-xs [overflow-wrap:anywhere]"
    >
      {children}
    </pre>
  </div>
);

/** Every attempt and exactly what was sent, for whoever runs the receiving system. */
const TechnicalDetails = ({ step }: { step: RunStep }) => (
  <Collapsible>
    <CollapsibleTrigger className="group/more flex items-center gap-1 text-sm text-blue-700 hover:underline">
      <ChevronRight className="size-4 transition-transform group-data-[state=open]/more:rotate-90" aria-hidden />
      Technical details
    </CollapsibleTrigger>
    <CollapsibleContent className="space-y-3 pt-2">
      {step.attempts.map(({ at, ms, status, answer, problem }) => (
        <div key={at} className="space-y-1 rounded-md border p-3 text-sm">
          <p>
            {formatDateTime(at)}: {status ? `answered with ${status}` : "no answer"} after {(ms / 1000).toFixed(1)} s
          </p>
          {problem?.detail && !status && <p className="text-xs text-muted-foreground">{problem.detail}</p>}
          {answer && <Code label="The receiver's answer">{prettyJson(answer)}</Code>}
        </div>
      ))}
      {step.request && "url" in step.request && (
        <Code label={`What was sent to ${step.request.url}`}>{prettyJson(step.request.body)}</Code>
      )}
    </CollapsibleContent>
  </Collapsible>
);

/** Problems that are solved by changing the connection. */
const CONNECTION_PROBLEMS = ["refused_key", "not_found", "unknown_address", "unsafe_address", "moved", "gone"];

const stepTitle = ({ status, action, request, connection_name }: RunStep): string => {
  const person = request && "to" in request ? request.to : undefined;
  switch (action.kind) {
    case "webhook": {
      const receiver = connection_name ?? "a deleted connection";
      return {
        done: `Webhook sent to ${receiver}`,
        failed: `Webhook to ${receiver} failed`,
        retrying: `Sending to ${receiver} again soon`,
        waiting: `Sending to ${receiver}`,
      }[status];
    }
    case "email":
      return {
        done: `Email sent to ${person}`,
        failed: "Email not sent",
        retrying: "Sending the email again soon",
        waiting: "Sending an email",
      }[status];
    case "task":
      return status === "done"
        ? `Task created for ${person}`
        : status === "failed"
          ? "Task not created"
          : "Create a task";
    case "notice":
      return status === "done"
        ? `${person} was notified`
        : status === "failed"
          ? "Nobody was notified"
          : "Notify a person";
  }
};

const StepStation = ({ step }: { step: RunStep }) => {
  const tries = step.attempts.length;
  return (
    <Station state={step.status} title={stepTitle(step)} at={step.finished_at}>
      {step.problem && step.status !== "done" && (
        <div className="space-y-1 text-sm">
          <p className="text-foreground">{step.problem.title}.</p>
          <p className="text-muted-foreground">{step.problem.advice}</p>
          {CONNECTION_PROBLEMS.includes(step.problem.code) && (
            <Link to={automationUrls.list} className="text-blue-700 hover:underline">
              Open connections
            </Link>
          )}
        </div>
      )}
      {step.request && "title" in step.request && (
        <div className="space-y-1 rounded-md border bg-surface p-3 text-sm [overflow-wrap:anywhere]">
          <p className="font-medium text-foreground">{step.request.title}</p>
          {step.request.text && <p className="whitespace-pre-wrap text-muted-foreground">{step.request.text}</p>}
        </div>
      )}
      {step.status === "waiting" && step.action.wait && step.next_attempt_at && (
        <p className="text-sm text-muted-foreground">Planned for {formatDateTime(step.next_attempt_at)}.</p>
      )}
      {step.status === "retrying" && step.next_attempt_at && (
        <p className="text-sm text-muted-foreground">
          Tried {tries} time{tries === 1 ? "" : "s"}. The next attempt is at {formatDateTime(step.next_attempt_at)}.
        </p>
      )}
      {step.status === "done" && tries > 1 && (
        <p className="text-sm text-muted-foreground">It took {tries} attempts.</p>
      )}
      {step.action.kind === "webhook" && (tries > 0 || step.request) && <TechnicalDetails step={step} />}
    </Station>
  );
};

/** What happened, with the time that was chosen: "1 day before an interview". */
const runTitle = ({ event_label, context }: AutomationRunDetail, event?: CatalogueEvent) =>
  event?.time && context.timing ? capitalize(timedText(event.time, context.timing)) : event_label;

/** The way of one event through an automation: what happened, what was checked, and what was done. */
export const RunPath = ({ run, catalogue }: { run: AutomationRunDetail; catalogue: Catalogue }) => {
  const event = catalogue.events.find(({ type }) => type === run.event_type);
  const module = event?.module;
  const changes = Object.entries(run.context.changes);
  const unmet = run.checks.filter(({ met }) => !met).length;
  // A test goes on where a real event would stop.
  const isOverridden = run.is_test && unmet > 0 && (run.automation?.match === "all" || unmet === run.checks.length);
  return (
    <ol>
      <Station state="done" title={runTitle(run, event)} at={run.event?.created_at ?? run.created_at}>
        <p className="text-sm text-muted-foreground">{run.record_label}</p>
        {changes.length > 0 && (
          <ul className="space-y-1 text-sm text-muted-foreground">
            {changes.map(([name, { from, to }]) => {
              const field = findField(catalogue, `${module}.${name}`);
              return (
                <li key={name}>
                  {field?.label ?? name}: {valueText(from, field)} → {valueText(to, field)}
                </li>
              );
            })}
          </ul>
        )}
      </Station>
      <Station
        state={run.status === "not_met" || isOverridden ? "not_met" : "done"}
        title={
          !run.checks.length
            ? "No conditions"
            : isOverridden
              ? "Conditions not met, done anyway because this is a test"
              : run.status === "not_met"
                ? "Conditions not met"
                : "Conditions met"
        }
      >
        {run.checks.length > 0 ? (
          <ul className="space-y-1 text-sm">
            {run.checks.map(({ condition, actual, met }, index) => (
              <li key={index} className="flex gap-2">
                {met ? (
                  <Check className="mt-0.5 size-4 shrink-0 text-green-600" aria-label="Met" />
                ) : (
                  <X className="mt-0.5 size-4 shrink-0 text-red-600" aria-label="Not met" />
                )}
                <span>
                  {conditionText(catalogue, condition)}
                  {!met && (
                    <span className="text-muted-foreground">
                      {" "}
                      (it was {valueText(actual, findField(catalogue, condition.field))})
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">It runs every time this happens.</p>
        )}
      </Station>
      {run.steps.map((step) => (
        <StepStation key={step.id} step={step} />
      ))}
    </ol>
  );
};
