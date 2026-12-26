import { Op } from "sequelize";
import {
  Automation,
  AutomationConnection,
  AutomationRun,
  AutomationStep,
  AutomationTemplate,
  CalendarAccount,
  CalendarEntry,
  IncomingAddress,
  IncomingMessage,
  Interview,
} from "../models";
import { AI_IS_SET_UP } from "../services/aiParsingService";
import { findAccount, isSignedIn } from "../services/calendar/accounts";
import { isGoogleSetUp } from "../services/calendar/google";
import { findLink } from "../services/calendar/link";
import { getHourlyCostOf } from "../services/settingsService";
import { canSendEmail } from "../utils/email";
import { CHOICES } from "./choices";
import { INTEGRATIONS, OWN, takesEvents, type Integration } from "./integrations";
import { isItsFault } from "./connectionHealth";
import { explain } from "./problems";
import { connectionIdOf, type ActionKind, type ProblemCode } from "./types";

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
    where: { kind: ["webhook", "call", "email", "agent"], status: ["done", "failed"] },
    attributes: ["kind", "status", "finished_at", "action", "problem"],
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
  const uses = ({ actions }: Pick<Automation, "actions">) => actions.some((action) => connectionIdOf(action) === id);
  const { last_done, ...counts } = countOf(steps.filter(({ action }) => uses({ actions: [action] })));
  const isTestNewest = !!last_test && (!last_done || new Date(last_test.at) >= last_done);
  // Its owner paused it when there is no reason with it.
  const isOff = !!paused_at && !paused_by;
  // Someone who tries a wrong value learns about the value. The connection worked.
  const found = isTestNewest && last_test.problem && isItsFault(last_test.problem) ? last_test.problem : undefined;
  const problem = isOff ? undefined : (paused_by ?? found);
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
    addresses.map(async ({ id, is_active, next_fetch_at, last_fetch, template }) => {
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
      const isOn = (is_active || !!next_fetch_at) && template!.is_active;
      const isLastUsed = messages.length > 0 && isUsed(messages[0]);
      const problem =
        (next_fetch_at && last_fetch?.problem) ||
        (messages.length && !isLastUsed ? { code: "nothing_used" as const } : undefined);
      return {
        id: template!.id,
        name: template!.name,
        address: null,
        state: !isOn ? "off" : problem ? "attention" : messages.length || last_fetch ? "connected" : "untested",
        problem: (isOn && explain(problem)) || null,
        is_paused: false,
        last_used: latest(messages[0]?.created_at, last_fetch?.at),
        worked,
        failed: recent.length - worked,
        used_by: [],
      } satisfies Account;
    }),
  );
};

/** The link that the person's calendar reads. Its figure is what is still to come in it. */
const describeCalendarLink = async (userId: string): Promise<Account[]> => {
  const link = await findLink(userId);
  if (!link) return [];
  const worked = await Interview.count({
    where: { interviewer_id: userId, status: "scheduled", scheduled_at: { [Op.gte]: new Date() } },
  });
  return [
    {
      id: link.id,
      name: "Calendar Link",
      address: null,
      state: link.last_read_at ? "connected" : "untested",
      problem: null,
      is_paused: false,
      last_used: link.last_read_at ?? null,
      worked,
      failed: 0,
      used_by: [],
    },
  ];
};

/** The person's own calendar. Its figures are the interviews of the last 30 days in it. */
const describeCalendar = async (userId: string): Promise<Account[]> => {
  const account = await findAccount(userId);
  // Disconnected by the person, so it is only something that can be connected.
  if (!account || (!isSignedIn(account) && !account.problem)) return [];
  const since = { [Op.gte]: new Date(Date.now() - DAYS * 86_400_000) };
  const entries = await CalendarEntry.findAll({
    where: { account_id: account.id, created_at: since },
    attributes: ["sent"],
  });
  const worked = entries.filter(({ sent }) => sent).length;
  return [describeAccount(account, worked, entries.length - worked)];
};

const describeAccount = (
  { id, email, problem, last_used_at }: CalendarAccount,
  worked: number,
  failed: number,
): Account => ({
  id,
  name: email,
  address: null,
  state: problem ? "attention" : "connected",
  problem: explain(problem ? { code: problem as ProblemCode } : undefined) ?? null,
  is_paused: false,
  last_used: last_used_at ?? null,
  worked,
  failed,
  used_by: [],
});

export const SERVICES: Record<string, { isSetUp: () => boolean; kind: ActionKind }> = {
  gemini: { isSetUp: () => AI_IS_SET_UP, kind: "agent" },
  email: { isSetUp: canSendEmail, kind: "email" },
};

const describeService = (key: string, name: string, steps: AutomationStep[]): Account => {
  const { isSetUp, kind } = SERVICES[key];
  const own = steps.filter((step) => step.kind === kind);
  const { last_done, ...counts } = countOf(own);
  const problem = isSetUp() && own[0]?.status === "failed" ? own[0].problem : undefined;
  return {
    id: null,
    name,
    address: null,
    state: !isSetUp() ? "off" : problem ? "attention" : "connected",
    problem: explain(problem) ?? null,
    is_paused: false,
    last_used: last_done ?? null,
    ...counts,
    used_by: [],
  };
};

const MINUTES = Object.fromEntries(CHOICES.actions.map(({ key, minutes }) => [key, minutes]));

/** "Can: Create an employee, Find an employee" */
const descriptionOf = ({ operations }: AutomationConnection) =>
  operations?.length ? `Can: ${operations.map(({ name }) => name).join(", ")}` : "Has no actions yet";

/** How each connection of this person is doing, the same everywhere in the app. */
export const connectionStates = async (userId: string, connections: AutomationConnection[]) => {
  const steps = connections.length ? await stepsOf(userId) : [];
  return new Map(connections.map((connection) => [connection.id, describeAddress(connection, steps, []).state]));
};

/** Every integration with what the person connected, and how that is doing. */
export const listIntegrations = async (userId: string) => {
  const [steps, automations, connections, incoming, calendars, links, hourlyCost] = await Promise.all([
    stepsOf(userId),
    Automation.findAll({ where: { created_by: userId }, order: [["name", "ASC"]] }),
    AutomationConnection.findAll({ where: { created_by: userId }, order: [["name", "ASC"]] }),
    describeIncoming(userId),
    describeCalendar(userId),
    describeCalendarLink(userId),
    getHourlyCostOf(userId),
  ]);
  const sent = steps.filter(({ kind }) => kind === "webhook" || kind === "call");
  const describe = ({ address, operations, ...integration }: Integration, accounts: Account[]) => {
    const worked = accounts.reduce((sum, one) => sum + one.worked, 0);
    const saved_minutes =
      integration.by === "address" ? worked * MINUTES[takesEvents(integration.key) ? "webhook" : "call"] : null;
    return {
      ...integration,
      address: address && { label: address.label, placeholder: address.placeholder, fixed: address.fixed },
      operations: operations ?? [],
      accounts,
      /** An estimate of what a person would have taken to pass these on by hand. */
      saved_minutes,
      saved_cost: saved_minutes === null || hourlyCost === null ? null : (saved_minutes / 60) * hourlyCost,
    };
  };
  return INTEGRATIONS.flatMap((integration) => {
    const { key, by, name } = integration;
    if (by === "server") return [describe(integration, [describeService(key, name, steps)])];
    if (by === "mapping") return [describe(integration, incoming)];
    if (by === "link") return [describe(integration, links)];
    // Nobody can sign in before whoever runs the app has a project at Google.
    if (by === "account") return isGoogleSetUp() ? [describe(integration, calendars)] : [];
    const own = connections.filter((connection) => connection.integration === key);
    const accounts = own.map((connection) => describeAddress(connection, sent, automations));
    if (key !== OWN) return [describe(integration, accounts)];
    // Each system that someone described has a card of its own, like the ready-made ones.
    return [
      describe(integration, []),
      ...own.map((connection, index) =>
        describe(
          {
            ...integration,
            key: `${OWN}:${connection.id}`,
            name: connection.name,
            description: descriptionOf(connection),
          },
          [accounts[index]],
        ),
      ),
    ];
  });
};
