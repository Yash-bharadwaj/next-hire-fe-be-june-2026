import { Automation, AutomationRun, AutomationStep } from "../models";
import { isReady } from "../ai/choices";
import { companyOf } from "../services/companies";
import { canSendEmail } from "../utils/email";
import { keptBy, namesOf, perform, type Work } from "./actions";
import { eventsIn, findEvent, labelOf } from "./catalogue";
import { checkConditions, withTiming } from "./context";
import { toHtmlDocument, toHtmlEmail } from "./documents/html";
import { explain, isSkip } from "./problems";
import type { SampleEvent } from "./sample";
import { endOfNight } from "./texts";
import type { Action, ActionRequest, AutomationContext, ProblemCode } from "./types";

/*
 * Goes through the automations as if an event had just happened, up to the
 * point where something would be sent or saved. Nothing is.
 */

/** Stands in for what a receiver or agent will answer, which nobody knows yet. */
const expectedAnswer = (actions: Action[]) =>
  Object.fromEntries(actions.flatMap(keptBy).map(({ key, label }) => [key, `(${label})`]));

/** What a request would look like, with its pages laid out. */
const layOut = async (kind: Action["kind"], request?: ActionRequest) => {
  if (!request || !("title" in request)) return {};
  const { document, attachment } = request;
  return {
    ...(document && { document: await (kind === "email" ? toHtmlEmail : toHtmlDocument)(document) }),
    ...(attachment && { attachment: await toHtmlDocument(attachment) }),
  };
};

/** What would keep the action from being done right when its time comes. */
const wouldWaitFor = (action: Action, request: ActionRequest | undefined, automation: Automation) => {
  if (action.approve) return "to_approve";
  if (action.kind !== "email" || action.to !== "candidate") return undefined;
  if (request?.places?.some(({ value }) => value === null)) return "details_missing";
  // It says something about now, not about a time that is still to come.
  const isNight = !action.wait && !action.at_night && endOfNight(automation.time_zone ?? undefined);
  return isNight ? "night" : undefined;
};

const simulateAction = async (action: Action, position: number, work: Omit<Work, "step">) => {
  const step = AutomationStep.build({
    run_id: work.run.id,
    position,
    kind: action.kind,
    action,
    status: "waiting",
    attempts: [],
  });
  const result = await perform({ ...work, step, isRehearsal: true });
  const { request } = result;
  const isOff =
    (action.kind === "email" && !canSendEmail() && ("email_off" as const)) ||
    (action.kind === "agent" &&
      !(await isReady(await companyOf(work.automation.created_by), "agents")) &&
      ("ai_off" as const));
  const problem = "attempt" in result ? result.attempt.problem : isOff ? { code: isOff } : undefined;
  const statusOf = (code?: ProblemCode) => (code ? (isSkip({ code }) ? "skipped" : "failed") : "planned");
  return {
    ...step.toJSON(),
    ...(await namesOf(action, work)),
    status: statusOf(problem?.code),
    problem: explain(problem),
    request: request ?? null,
    pages: await layOut(action.kind, request),
    waits_for: wouldWaitFor(action, request, work.automation),
  };
};

/** Every automation of this person that the event would reach, with what each would do. */
export const simulate = async (userId: string, eventType: string, event: SampleEvent) => {
  const { module, action, record_id } = event;
  // One change can be several events: hiring someone also changes the status.
  const types = action === "timed" ? [eventType] : (await eventsIn({ ...event, action })).map(({ type }) => type);
  const automations = await Automation.findAll({
    where: { created_by: userId, event_type: [...new Set([eventType, ...types])] },
    order: [
      ["is_active", "DESC"],
      ["created_at", "ASC"],
    ],
  });
  return Promise.all(
    automations.map(async (automation) => {
      const answer = expectedAnswer(automation.actions);
      const context = withTiming({ ...event.context, answer } as AutomationContext, automation.timing);
      const { checks, met } = checkConditions(module, automation, context);
      const run = AutomationRun.build({
        automation_id: automation.id,
        event_type: automation.event_type,
        record_id,
        record_label: labelOf(module, context),
        is_test: false,
        status: met ? "waiting" : "not_met",
        context,
        checks,
      });
      const work = { run, automation, module };
      return {
        ...run.toJSON(),
        event_label: (await findEvent(automation.event_type))?.label ?? "Deleted trigger",
        automation: {
          id: automation.id,
          name: automation.name,
          match: automation.match,
          is_active: automation.is_active,
        },
        steps: met ? await Promise.all(automation.actions.map((one, index) => simulateAction(one, index, work))) : [],
      };
    }),
  );
};
