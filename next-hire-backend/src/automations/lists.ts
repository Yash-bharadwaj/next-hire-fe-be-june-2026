import { literal } from "sequelize";
import { Automation, type AutomationStep, sequelize } from "../models";
import type { RunStatus } from "../models/Automation";
import { CHOICES } from "./choices";
import { explain } from "./problems";

/* What the lists and pages of events, runs and outputs share. */

/** Automations are personal, and so is everything they did. */
export const ofOwner = (userId: string, attributes = ["id", "name"]) => ({
  model: Automation,
  as: "automation",
  attributes,
  where: { created_by: userId },
  required: true,
});

/** One event can start several automations. What needs the most attention comes first. */
export const BY_ATTENTION: RunStatus[] = ["failed", "to_approve", "retrying", "waiting", "done", "skipped", "not_met"];

/** The ids of the events that reached this person's automations, for `IN (...)`. */
export const eventsReaching = (
  userId: string,
  { statuses, automationId }: { statuses?: RunStatus[]; automationId?: string } = {},
) => {
  const text = (value: string) => sequelize.escape(value);
  return literal(
    `(SELECT run.event_id FROM automation_runs AS run
      JOIN automations AS automation ON automation.id = run.automation_id
      WHERE run.event_id IS NOT NULL AND automation.created_by = ${text(userId)}
      ${statuses ? `AND run.status IN (${statuses.map(text).join(", ")})` : ""}
      ${automationId ? `AND automation.id = ${text(automationId)}` : ""})`,
  );
};

const formatOf = ({ action }: AutomationStep) => {
  const format = CHOICES.formats.find(({ key }) => key === action.kind)?.label;
  return action.kind === "email" && action.attachment_id ? `${format} with PDF` : format;
};

/** An output as its list shows it: how it went, without what was sent. */
export const summarizeOutput = (step: AutomationStep) => {
  const { request: _request, attempts, locked_until: _locked, tries: _tries, ...rest } = step.get({ plain: true });
  return {
    ...rest,
    format: formatOf(step),
    /** Attempts after the first. */
    retries: Math.max(0, attempts.length - 1),
    /** How long the work itself took, without the waits. */
    ms: attempts.length ? attempts.reduce((sum, attempt) => sum + attempt.ms, 0) : null,
    problem: explain(step.problem),
  };
};

/** An output with everything about it. */
export const describeOutput = (step: AutomationStep) => ({
  ...summarizeOutput(step),
  request: step.request,
  attempts: step.attempts.map((attempt) => ({ ...attempt, problem: explain(attempt.problem) })),
});
