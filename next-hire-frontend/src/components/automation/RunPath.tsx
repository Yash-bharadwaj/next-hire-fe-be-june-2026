import { Check, X } from "lucide-react";
import { capitalize, conditionText, findField, timedText, valueText } from "@/lib/automations";
import type { AutomationRunDetail, CatalogueEvent } from "@/services/automationService";
import { Station } from "./Station";
import { StepStation, type PathProps } from "./StepStation";

/** What happened, with the time that was chosen: "1 day before an interview". */
const runTitle = ({ event_label, context }: AutomationRunDetail, event?: CatalogueEvent) =>
  event?.time && context.timing ? capitalize(timedText(event.time, context.timing)) : event_label;

/** The way of one event through an automation: what happened, what was checked, and what was done. */
export const RunPath = (path: PathProps) => {
  const { run, catalogue } = path;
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
        <StepStation key={step.id} step={step} {...path} />
      ))}
    </ol>
  );
};
