import { isDeepStrictEqual } from "node:util";
import type { Transaction, WhereOptions } from "sequelize";
import { Automation, AutomationTemplate } from "../models";
import { keptOf } from "./agents";
import { findEvent, type ModuleKey } from "./catalogue";
import type { Action, AgentContent, AgentTrigger } from "./types";
import { createWithVersion, updateWithVersion } from "./versions";

/*
 * When an agent starts by itself. It has an automation of its own for that:
 * "when a submission is received, ask this agent". So the engine does the work
 * like any other, with the same waits, attempts, limits and history. People set
 * it where they set up the agent, never as an event. Whoever needs conditions or
 * more actions makes an event of their own that uses the agent.
 */

type Start = Pick<AgentTrigger, "event_type" | "timing">;

/** What most often starts an agent about such a record. The app offers it first. */
export const USUAL_STARTS: Record<ModuleKey, Start> = {
  job: { event_type: "job.created", timing: null },
  candidate: { event_type: "candidate.resume_uploaded", timing: null },
  submission: { event_type: "submission.created", timing: null },
  interview: { event_type: "interview.scheduled", timing: null },
  placement: { event_type: "placement.started", timing: null },
  client: { event_type: "client.created", timing: null },
  task: { event_type: "task.created", timing: null },
  ticket: { event_type: "ticket.created", timing: null },
};

const PERSON = "{{candidate.first_name}} {{candidate.last_name}}";
/** How a notice names the record that the event is about. */
const NAMES: Record<ModuleKey, string> = {
  job: "{{job.title}}",
  candidate: PERSON,
  submission: `${PERSON}, {{job.title}}`,
  interview: `${PERSON}, {{job.title}}`,
  placement: `${PERSON}, {{job.title}}`,
  client: "{{client.name}}",
  task: "{{task.title}}",
  ticket: "{{ticket.title}}",
};

/** Several fields are often saved one after the other. One answer about all of them is enough. */
const PAUSE_AFTER_EDIT = { amount: 1, unit: "minutes" } as const;

/** The automations that are on. One that belongs to an agent rests while the agent is off. */
export const findActive = async (where: WhereOptions<Automation>): Promise<Automation[]> => {
  const automations = await Automation.findAll({
    where: { ...where, is_active: true },
    include: [{ model: AutomationTemplate, as: "agent", attributes: ["is_active"] }],
  });
  return automations.filter(isOn);
};

export const isOn = ({ is_active, agent }: Automation) => is_active && (agent?.is_active ?? true);

const triggerOf = (automation: Automation | undefined | null): AgentTrigger | null =>
  automation?.is_active
    ? {
        event_type: automation.event_type,
        timing: automation.timing,
        tell_me: automation.actions.some(({ kind }) => kind === "notice"),
      }
    : null;

/** When these agents start by themselves, by the id of the agent. Null: only when somebody presses Run. */
export const triggersOf = async (agentIds: string[]): Promise<Map<string, AgentTrigger | null>> => {
  const own = await Automation.findAll({ where: { agent_id: agentIds } });
  return new Map(agentIds.map((id) => [id, triggerOf(own.find(({ agent_id }) => agent_id === id))]));
};

const actionsFor = async (
  agent: AutomationTemplate,
  { event_type, tell_me }: AgentTrigger,
  before: Action[] = [],
): Promise<Action[]> => {
  const event = (await findEvent(event_type))!;
  const kept = before.flatMap((action) => (action.kind === "agent" ? action.keep : []));
  const ask: Action = {
    kind: "agent",
    agent_id: agent.id,
    keep: keptOf(agent.content as AgentContent, kept, new Set()),
    ...(event.action === "updated" && { wait: PAUSE_AFTER_EDIT }),
  };
  const name = agent.name.replace(/[{}]/g, "");
  return tell_me ? [ask, { kind: "notice", to: "me", title: `${name} has an answer: ${NAMES[event.module]}` }] : [ask];
};

interface Saving {
  /** Null: only when somebody presses Run. Left out: as it is. */
  trigger?: AgentTrigger | null;
  /** Whether the agent was off until now. What happened in the meantime doesn't start it. */
  isTurnedOn: boolean;
  userId: string;
  timeZone?: string;
}

/**
 * Saves when the agent starts, together with the agent. Its own automation stays
 * when it no longer starts by itself, because what it did is remembered there.
 */
export const saveTrigger = async (
  agent: AutomationTemplate,
  { trigger, isTurnedOn, userId, timeZone }: Saving,
  transaction: Transaction,
) => {
  const own = await Automation.findOne({ where: { agent_id: agent.id }, transaction });
  const wanted = trigger === undefined ? triggerOf(own) : trigger;
  if (!wanted) {
    if (own?.is_active) await updateWithVersion(own, { is_active: false }, userId, transaction);
    return;
  }
  const values = {
    name: agent.name,
    event_type: wanted.event_type,
    timing: wanted.timing ?? null,
    actions: await actionsFor(agent, wanted, own?.actions),
    is_active: true,
    ...(timeZone && { time_zone: timeZone }),
  };
  if (!own) {
    const more = { created_by: agent.created_by, agent_id: agent.id, match: "all" } as const;
    await createWithVersion(
      (within) =>
        Automation.create({ ...more, ...values, conditions: [], active_since: new Date() }, { transaction: within }),
      transaction,
    );
    return;
  }
  const isAnotherStart = own.event_type !== values.event_type || !isDeepStrictEqual(own.timing, values.timing);
  const startsNow = isTurnedOn || !own.is_active || isAnotherStart;
  await updateWithVersion(own, { ...values, ...(startsNow && { active_since: new Date() }) }, userId, transaction);
};
