import {
  Automation,
  AutomationConnection,
  AutomationRun,
  AutomationStep,
  AutomationTemplate,
  IncomingAddress,
  IncomingMessage,
} from "../models";
import { AI_IS_SET_UP } from "../services/aiParsingService";
import { getHourlyCostOf } from "../services/settingsService";
import { canSendEmail } from "../utils/email";
import { CHOICES } from "./choices";
import { INTEGRATIONS } from "./integrations";
import { explain } from "./problems";
import type { ActionKind } from "./types";

/** Runs are kept this long, so the numbers look back as far. */
const DAYS = 30;
/** More than anyone's automations send in that time. */
const MOST_ROWS = 10_000;

/**
 * connected: the last thing sent through it worked.
 * attention: it is paused, or the last thing went wrong.
 * untested: nothing has gone through it yet.
 * off: not set up, or turned off by its owner.
 */
type State = "connected" | "attention" | "untested" | "off";

export interface Account {
  /** Of the connection or the mapping. Empty for a service of the app. */
  id: string | null;
  name: string;
  address: string | null;
  state: State;
  problem: ReturnType<typeof explain> | null;
  is_paused: boolean;
  last_used: Date | string | null;
  /** In the last 30 days, without tests. */
  worked: number;
  failed: number;
  used_by: { id: string; name: string }[];
}

const latest = (...dates: (Date | string | null | undefined)[]) => {
  const times = dates.flatMap((date) => (date ? [new Date(date).getTime()] : []));
  return times.length ? new Date(Math.max(...times)) : null;
};

/** What the person's automations sent and made lately, newest first. */
const stepsOf = (created_by: string) =>
  AutomationStep.findAll({
    where: { kind: ["webhook", "email", "agent"], status: ["done", "failed"] },
    attributes: ["kind", "status", "finished_at", "action"],
    include: [
      {
        model: AutomationRun,
        as: "run",
        attributes: [],
        required: true,
        where: { is_test: false },
        include: [{ model: Automation, as: "automation", attributes: [], required: true, where: { created_by } }],
      },
    ],
    order: [["finished_at", "DESC"]],
    limit: MOST_ROWS,
  });

const countOf = (steps: AutomationStep[]) => {
  const worked = steps.filter(({ status }) => status === "done");
  return { worked: worked.length, failed: steps.length - worked.length, last_done: worked[0]?.finished_at };
};

const describeAddress = (
  connection: AutomationConnection,
  steps: AutomationStep[],
  automations: Automation[],
): Account => {
  const { id, name, url, last_test, paused_at, paused_by, failures } = connection;
  const uses = ({ actions }: Pick<Automation, "actions">) =>
    actions.some((action) => action.kind === "webhook" && action.connection_id === id);
  const { last_done, ...counts } = countOf(steps.filter(({ action }) => uses({ actions: [action] })));
  const isTestNewest = !!last_test && (!last_done || new Date(last_test.at) >= last_done);
  const problem = paused_by ?? (isTestNewest ? last_test.problem : undefined);
  // Its owner paused it when there is no reason with it.
  const isOff = !!paused_at && !paused_by;
  const state = isOff
    ? "off"
    : problem || failures > 0
      ? "attention"
      : last_done || last_test
        ? "connected"
        : "untested";
  return {
    id,
    name,
    address: new URL(url).host,
    state,
    problem: explain(problem) ?? null,
    is_paused: !!paused_at,
    last_used: latest(last_done, last_test?.at),
    ...counts,
    used_by: automations.filter(uses).map((one) => ({ id: one.id, name: one.name })),
  };
};

/** The mappings that let another system send data here. */
const describeIncoming = async (created_by: string): Promise<Account[]> => {
  const addresses = await IncomingAddress.findAll({
    where: { created_by },
    include: [{ model: AutomationTemplate, as: "template", required: true }],
  });
  return Promise.all(
    addresses.map(async ({ id, is_active, template }) => {
      const messages = await IncomingMessage.findAll({
        where: { address_id: id },
        attributes: ["added", "updated", "unchanged", "created_at"],
        order: [["created_at", "DESC"]],
        limit: MOST_ROWS,
      });
      const since = Date.now() - DAYS * 86_400_000;
      const isUsed = ({ added, updated, unchanged }: IncomingMessage) => added + updated + unchanged > 0;
      const recent = messages.filter(({ created_at }) => created_at.getTime() >= since);
      const worked = recent.filter(isUsed).length;
      const isOn = is_active && template!.is_active;
      return {
        id: template!.id,
        name: template!.name,
        address: null,
        state: !isOn ? "off" : !messages.length ? "untested" : isUsed(messages[0]) ? "connected" : "attention",
        problem: isOn && messages.length && !isUsed(messages[0]) ? explain({ code: "nothing_used" })! : null,
        is_paused: false,
        last_used: messages[0]?.created_at ?? null,
        worked,
        failed: recent.length - worked,
        used_by: [],
      } satisfies Account;
    }),
  );
};

export const SERVICES: Record<string, { isSetUp: () => boolean; kind: ActionKind }> = {
  gemini: { isSetUp: () => AI_IS_SET_UP, kind: "agent" },
  email: { isSetUp: canSendEmail, kind: "email" },
};

const describeService = (key: string, name: string, steps: AutomationStep[]): Account => {
  const { isSetUp, kind } = SERVICES[key];
  const { last_done, ...counts } = countOf(steps.filter((step) => step.kind === kind));
  return {
    id: null,
    name,
    address: null,
    state: isSetUp() ? "connected" : "off",
    problem: null,
    is_paused: false,
    last_used: last_done ?? null,
    ...counts,
    used_by: [],
  };
};

const MINUTES = Object.fromEntries(CHOICES.actions.map(({ key, minutes }) => [key, minutes]));

/** Every integration with what the person connected, and how that is doing. */
export const listIntegrations = async (userId: string) => {
  const [steps, automations, connections, incoming, hourlyCost] = await Promise.all([
    stepsOf(userId),
    Automation.findAll({ where: { created_by: userId }, order: [["name", "ASC"]] }),
    AutomationConnection.findAll({ where: { created_by: userId }, order: [["name", "ASC"]] }),
    describeIncoming(userId),
    getHourlyCostOf(userId),
  ]);
  const webhooks = steps.filter(({ kind }) => kind === "webhook");
  return INTEGRATIONS.map(({ address, ...integration }) => {
    const { key, by, name } = integration;
    const accounts =
      by === "server"
        ? [describeService(key, name, steps)]
        : by === "mapping"
          ? incoming
          : connections
              .filter((connection) => connection.integration === key)
              .map((connection) => describeAddress(connection, webhooks, automations));
    const saved_minutes =
      by === "address" ? accounts.reduce((sum, { worked }) => sum + worked, 0) * MINUTES.webhook : null;
    return {
      ...integration,
      address: address && { label: address.label, placeholder: address.placeholder },
      accounts,
      /** An estimate of what a person would have taken to pass these on by hand. */
      saved_minutes,
      saved_cost: saved_minutes === null || hourlyCost === null ? null : (saved_minutes / 60) * hourlyCost,
    };
  });
};
