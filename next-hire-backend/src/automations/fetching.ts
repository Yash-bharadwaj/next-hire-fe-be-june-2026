import { randomUUID } from "node:crypto";
import { Op } from "sequelize";
import { createError } from "../middleware/errorHandler";
import { AutomationConnection, AutomationTemplate, IncomingAddress, IncomingMessage } from "../models";
import type { FetchPlan, FetchResult } from "../models/Automation";
import { logger } from "../utils/logger";
import { isUuid } from "../utils/uuid";
import { findOperation, prepareCall, sendCall } from "./calls";
import { CHOICES } from "./choices";
import { noteResult } from "./connectionHealth";
import { readValues, typedText } from "./connectionInput";
import { incomingOf, mayStillAdd, takeIn, type Received } from "./incoming";
import { isEmptyList, parseJson } from "./mappings/theirs";
import { MAX_RECORDS_ANSWER } from "./sendWebhook";
import { fieldsIn, fillPlaces } from "./texts";
import type { MappingContent, RunProblem } from "./types";

/*
 * Many systems don't send what is new there, but answer when they are asked.
 * An incoming mapping can ask one of the person's integrations every now and
 * then, and takes in the records of its answer.
 */

/** The one detail that a fetch can send along, so that a system answers only with what is newer. */
export const SINCE = "fetch.last";

const contentOf = ({ content }: AutomationTemplate) => content as MappingContent;

/** Otherwise every fetch would add the same records again. Candidates are known by their email address. */
const canTellApart = (template: AutomationTemplate) => !!contentOf(template).key || template.module === "candidate";

/** Checks what someone chose, and gives back only what belongs in a plan. */
const readPlan = async (body: Record<string, unknown>, template: AutomationTemplate): Promise<FetchPlan> => {
  const { connection_id: id } = body;
  const connection = isUuid(id)
    ? await AutomationConnection.findOne({ where: { id, created_by: template.created_by } })
    : null;
  if (!connection) throw createError("Choose an integration", 400);
  const operation = findOperation(connection, body.operation);
  if (!operation) throw createError(`Choose what to ask "${connection.name}"`, 400);
  if (!CHOICES.fetch_every.some(({ key }) => key === String(body.every))) {
    throw createError("Choose how often to fetch", 400);
  }
  if (body.is_active === true && !canTellApart(template)) {
    throw createError("Choose the unique ID in the source first, so that no record is added twice", 409);
  }
  const values = readValues(operation, body.values, (text, name) => {
    if (fieldsIn(text).some((path) => path !== SINCE))
      throw createError(`"${name}" has a detail that isn't known`, 400);
    return typedText(text, name);
  });
  return { connection_id: connection.id, operation: operation.key, values, every: Number(body.every) };
};

/** Saves what to fetch, and starts or stops it. The first time comes at once. */
export const saveFetch = async (template: AutomationTemplate, body: Record<string, unknown>) => {
  const fetch = await readPlan(body, template);
  const next_fetch_at = body.is_active === true ? new Date() : null;
  return (await incomingOf(template)).update({ fetch, next_fetch_at });
};

/** The mappings of a person that fetch through a connection, all of them or with some of its actions. */
export const fetchingThrough = async (
  { id, created_by }: AutomationConnection,
  uses: (operation: string) => boolean = () => true,
) => {
  const plans = await IncomingAddress.findAll({
    where: { created_by, fetch: { [Op.not]: null } },
    include: [{ model: AutomationTemplate, as: "template", required: true }],
  });
  return plans
    .filter(({ fetch }) => fetch?.connection_id === id && uses(fetch.operation))
    .map(({ template }) => template!);
};

const NOTHING: Received = { added: 0, updated: 0, unchanged: 0, problems: [] };

const ask = async (
  template: AutomationTemplate,
  plan: FetchPlan,
  since?: string,
): Promise<{ problem: RunProblem } | { received: Received }> => {
  const failed = (code: RunProblem["code"], detail?: string) => ({ problem: { code, detail } });
  if (!(await mayStillAdd(template))) return failed("no_access");
  if (!canTellApart(template)) return failed("no_unique_id");
  const connection = await AutomationConnection.findOne({
    where: { id: plan.connection_id, created_by: template.created_by },
  });
  if (!connection) return failed("no_connection");
  if (connection.paused_at) return failed("paused");
  const operation = findOperation(connection, plan.operation);
  if (!operation) return failed("no_operation");
  const call = prepareCall(connection, operation, plan.values, {
    fill: (text) => fillPlaces(text, () => since ?? ""),
    valueOf: () => undefined,
  });
  if ("problem" in call) return call;
  const {
    attempt,
    cause,
    fullAnswer = "",
  } = await sendCall(connection, call, {
    id: randomUUID(),
    needsAnswer: true,
    longest: MAX_RECORDS_ANSWER,
  });
  await noteResult(connection, cause);
  if (attempt.problem) return { problem: attempt.problem };
  try {
    const isEmpty = !fullAnswer.trim() || isEmptyList(parseJson(fullAnswer), contentOf(template).theirs?.list ?? "");
    return { received: isEmpty ? NOTHING : await takeIn(template, fullAnswer) };
  } catch (error) {
    const { statusCode, message } = error as Error & { statusCode?: number };
    if (!statusCode) throw error;
    return failed("no_records", message);
  }
};

/** A line in the list of what came, unless it would only say the same as the one before. */
const note = async (address_id: string, received: Received) => {
  const isNews = received.added + received.updated > 0;
  if (!isNews && !received.problems.length) return;
  const last = await IncomingMessage.findOne({ where: { address_id }, order: [["created_at", "DESC"]] });
  if (!isNews && JSON.stringify(last?.problems) === JSON.stringify(received.problems)) return;
  await IncomingMessage.create({ address_id, ...received, finished_at: new Date() });
};

/** Asks once, takes in what is new, and remembers how it went. */
export const fetchNow = async (address: IncomingAddress, template: AutomationTemplate): Promise<FetchResult> => {
  if (!address.fetch) throw createError("Choose first what to fetch", 409);
  const at = new Date().toISOString();
  const before = address.last_fetch?.worked_at;
  const answer = await ask(template, address.fetch, before);
  const { problems: _problems, ...counts } = "received" in answer ? answer.received : NOTHING;
  const result: FetchResult = {
    at,
    ...counts,
    ...("problem" in answer ? { problem: answer.problem, ...(before && { worked_at: before }) } : { worked_at: at }),
  };
  if ("received" in answer) await note(address.id, answer.received);
  await address.update({ last_fetch: result });
  return result;
};

const AT_ONCE = 5;

/** Does every fetch whose time has come. */
export const fetchDue = async (): Promise<void> => {
  const due = await IncomingAddress.findAll({
    where: { next_fetch_at: { [Op.lte]: new Date() } },
    include: [{ model: AutomationTemplate, as: "template", required: true }],
    order: [["next_fetch_at", "ASC"]],
    limit: AT_ONCE,
  });
  await Promise.all(
    due.map(async (address) => {
      const { id, fetch, next_fetch_at, template } = address;
      const next = fetch && template!.is_active ? new Date(Date.now() + fetch.every * 60_000) : null;
      // Another server may be looking too. Only one of them gets to move the time.
      const [isMine] = await IncomingAddress.update({ next_fetch_at: next }, { where: { id, next_fetch_at } });
      if (!isMine || !next) return;
      await fetchNow(address, template!).catch((error) =>
        logger.error(`Fetching for mapping ${template!.id} failed`, error),
      );
    }),
  );
};
