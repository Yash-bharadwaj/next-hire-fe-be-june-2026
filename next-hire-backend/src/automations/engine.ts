import { Op, type ModelStatic, type Transaction } from "sequelize";
import { Automation, AutomationConnection, AutomationEvent, AutomationRun, AutomationStep, sequelize } from "../models";
import type { RunStatus } from "../models/Automation";
import { logger } from "../utils/logger";
import { maySee } from "./access";
import { eventsIn, findEvent, isModule, labelOf } from "./catalogue";
import { buildContext, checkConditions, withoutPrivate } from "./context";
import { canPass } from "./problems";
import { decrypt, signatureHeaders } from "./secrets";
import { sendWebhook, type SendResult } from "./sendWebhook";
import type { ProblemCode } from "./types";

/**
 * How automation works, from change to webhook:
 *
 * 1. The recorder (recorder.ts) saves an event together with every change.
 * 2. `startRuns` finds the automations waiting for that event whose owner may
 *    see the record, checks their conditions, and saves a run for each, with a
 *    step for every action.
 * 3. `takeStep` does one action. A problem that can pass is tried again later,
 *    any other waits for a person.
 *
 * The database is the queue, so nothing is lost when the server stops, and
 * several servers can share the work: each claims a row for a short time, and
 * one that a stopped server left behind becomes free by itself. A webhook can
 * therefore arrive twice in rare cases, always with the same `webhook-id`.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** How often to look for work that nothing woke us for: retries, and what other servers left. */
const LOOK_EVERY = 15_000;
/** Longer than an action can take. */
const CLAIM_FOR = 2 * MINUTE;
const EVENTS_AT_ONCE = 20;
const STEPS_AT_ONCE = 10;
const KEEP_FOR = 30 * DAY;

/** The waits between attempts. After the last one, a person has to press Retry. */
const RETRY_AFTER = [1, 5, 30, 120, 480, 1440].map((minutes) => minutes * MINUTE);
const retryDelays = () =>
  process.env.NODE_ENV === "test" && process.env.AUTOMATION_RETRY_MS
    ? process.env.AUTOMATION_RETRY_MS.split(",").map(Number)
    : RETRY_AFTER;

const isFree = () => ({ locked_until: { [Op.or]: [{ [Op.is]: null }, { [Op.lt]: new Date() }] } });

/** Takes a row for this server, unless another was first, and reads what is in it by now. */
const claim = async (
  model: ModelStatic<AutomationEvent> | ModelStatic<AutomationStep>,
  row: AutomationEvent | AutomationStep,
): Promise<boolean> => {
  const [taken] = await (model as ModelStatic<AutomationStep>).update(
    { locked_until: new Date(Date.now() + CLAIM_FOR) },
    { where: { id: row.id, status: row.status as AutomationStep["status"], ...isFree() } },
  );
  if (taken === 1) await row.reload();
  return taken === 1;
};

const startRuns = async (event: AutomationEvent) => {
  const { module, record_id, visible_to } = event;
  const types = isModule(module) ? (await eventsIn(event)).map(({ type }) => type) : [];
  const automations = await Automation.findAll({
    where: { event_type: types, is_active: true, active_since: { [Op.lte]: event.created_at } },
  });
  const allowed: Automation[] = [];
  for (const automation of automations) {
    const owner = automation.created_by;
    const sees = visible_to ? visible_to.includes(owner) : isModule(module) && (await maySee(owner, module, record_id));
    if (sees) allowed.push(automation);
  }
  const context =
    allowed.length > 0 && isModule(module)
      ? await buildContext(module, record_id, event.snapshot, event.changes)
      : undefined;

  await sequelize.transaction(async (transaction) => {
    for (const automation of allowed) {
      if (!context || !isModule(module)) break;
      const { checks, met } = checkConditions(module, automation, context);
      const run = await AutomationRun.create(
        {
          automation_id: automation.id,
          event_id: event.id,
          event_type: automation.event_type,
          record_id,
          record_label: labelOf(module, context),
          is_test: false,
          status: met ? "waiting" : "not_met",
          context,
          checks,
          finished_at: met ? null : new Date(),
        },
        { transaction },
      );
      if (met) await addSteps(run, automation, transaction);
    }
    await event.update({ status: "done", locked_until: null }, { transaction });
  });
};

const addSteps = (run: AutomationRun, automation: Automation, transaction?: Transaction, claimed = false) =>
  Promise.all(
    automation.actions.map((action, position) =>
      AutomationStep.create(
        {
          run_id: run.id,
          position,
          action,
          status: "waiting",
          attempts: [],
          next_attempt_at: new Date(),
          locked_until: claimed ? new Date(Date.now() + CLAIM_FOR) : null,
        },
        { transaction },
      ),
    ),
  );

/** The run as a whole, from its steps. */
const statusOf = (steps: AutomationStep[]): RunStatus =>
  (["waiting", "retrying", "failed"] as const).find((status) => steps.some((step) => step.status === status)) ?? "done";

const updateRun = async (runId: string) => {
  const status = statusOf(await AutomationStep.findAll({ where: { run_id: runId }, attributes: ["status"] }));
  const isOver = status === "done" || status === "failed";
  await AutomationRun.update({ status, finished_at: isOver ? new Date() : null }, { where: { id: runId } });
};

const notSent = (code: ProblemCode, detail?: string): SendResult => ({
  attempt: { at: new Date().toISOString(), ms: 0, problem: { code, detail } },
});

const deliver = async (step: AutomationStep, run: AutomationRun): Promise<SendResult> => {
  const automation = run.automation!;
  const { module } = (await findEvent(run.event_type)) ?? {};
  if (!module) return notSent("internal", `Unknown event ${run.event_type}`);
  if (!automation.is_active && !run.is_test) return notSent("turned_off");
  // Checked again on every attempt: a retry can be a day later.
  const wasDeleted = run.event?.action === "deleted";
  if (!wasDeleted && !(await maySee(automation.created_by, module, run.record_id))) return notSent("no_access");
  const connection = await AutomationConnection.findOne({
    where: { id: step.action.connection_id, created_by: automation.created_by },
  });
  if (!connection) return notSent("no_connection");

  const body =
    step.request?.body ??
    JSON.stringify({
      type: run.event_type,
      timestamp: run.event?.created_at ?? run.created_at,
      ...(run.is_test && { test: true }),
      data: withoutPrivate(module, run.context, step.action.include),
    });
  await step.update({ request: { url: connection.url, body } });

  return sendWebhook(connection.url, body, {
    ...(connection.auth_header_name &&
      connection.auth_header_value && {
        [connection.auth_header_name]: decrypt(connection.auth_header_value),
      }),
    ...signatureHeaders(decrypt(connection.signing_secret), step.id, body),
  });
};

/** Does one claimed step, and saves how it went. */
const takeStep = async (step: AutomationStep) => {
  const run = await AutomationRun.findByPk(step.run_id, {
    include: [
      { model: Automation, as: "automation" },
      { model: AutomationEvent, as: "event" },
    ],
  });
  if (!run?.automation) return;
  const { attempt, retryAfter } = await deliver(step, run).catch((error: Error) => {
    logger.error(`Automation step ${step.id} failed`, error);
    return notSent("internal");
  });

  const { problem } = attempt;
  const wait = retryDelays().at(step.tries);
  const isTriedAgain = !!problem && canPass(problem) && !run.is_test && wait !== undefined;
  await step.update({
    status: !problem ? "done" : isTriedAgain ? "retrying" : "failed",
    attempts: [...step.attempts, attempt],
    tries: step.tries + 1,
    problem: problem ?? null,
    // The receiver may ask for more time, but not for more than a day.
    next_attempt_at: isTriedAgain ? new Date(Date.now() + Math.min(Math.max(wait, retryAfter ?? 0), DAY)) : null,
    locked_until: null,
    finished_at: isTriedAgain ? null : new Date(),
  });
  await updateRun(run.id);
};

/** Does what is due. True when there may be more. */
const workOnce = async (): Promise<boolean> => {
  const events = await AutomationEvent.findAll({
    where: { status: "new", ...isFree() },
    order: [["created_at", "ASC"]],
    limit: EVENTS_AT_ONCE,
  });
  for (const event of events) {
    if (!(await claim(AutomationEvent, event))) continue;
    await startRuns(event).catch((error) => logger.error(`Automation event ${event.id} failed`, error));
  }

  const steps = await AutomationStep.findAll({
    where: { status: ["waiting", "retrying"], next_attempt_at: { [Op.lte]: new Date() }, ...isFree() },
    order: [["next_attempt_at", "ASC"]],
    limit: STEPS_AT_ONCE,
  });
  await Promise.all(
    steps.map(async (step) => {
      try {
        if (await claim(AutomationStep, step)) await takeStep(step);
      } catch (error) {
        logger.error(`Automation step ${step.id} failed`, error);
      }
    }),
  );
  return events.length > 0 || steps.length > 0;
};

const removeOld = async () => {
  const old = { created_at: { [Op.lt]: new Date(Date.now() - KEEP_FOR) } };
  await AutomationRun.destroy({ where: old });
  await AutomationEvent.destroy({ where: old });
};

let isStarted = false;
let isWorking = false;
let isWokenAgain = false;
let lookTimer: NodeJS.Timeout | undefined;
let lastCleanUp = 0;

/** Looks for work now. Does nothing outside the server, such as in a script. */
export const wakeEngine = () => {
  if (!isStarted) return;
  if (isWorking) {
    isWokenAgain = true;
    return;
  }
  isWorking = true;
  void (async () => {
    try {
      do isWokenAgain = false;
      while ((await workOnce()) || isWokenAgain);
      if (Date.now() - lastCleanUp > DAY) {
        lastCleanUp = Date.now();
        await removeOld();
      }
    } catch (error) {
      logger.error("Automation engine: could not look for work", error);
    } finally {
      isWorking = false;
    }
  })();
};

export const startEngine = () => {
  isStarted = true;
  lookTimer = setInterval(wakeEngine, process.env.NODE_ENV === "test" ? 100 : LOOK_EVERY);
  wakeEngine();
};

export const stopEngine = () => {
  isStarted = false;
  clearInterval(lookTimer);
};

/** Sends a test right away, whether or not the conditions are met, and never again by itself. */
export const runTest = async (
  automation: Automation,
  event: Pick<AutomationEvent, "module" | "record_id" | "changes" | "snapshot">,
) => {
  const { module, record_id } = event;
  if (!isModule(module)) throw new Error(`Unknown module ${module}`);
  const context = await buildContext(module, record_id, event.snapshot, event.changes);
  const { checks } = checkConditions(module, automation, context);
  const run = await AutomationRun.create({
    automation_id: automation.id,
    event_type: automation.event_type,
    record_id,
    record_label: labelOf(module, context),
    is_test: true,
    status: "waiting",
    context,
    checks,
  });
  const steps = await addSteps(run, automation, undefined, true);
  await Promise.all(steps.map(takeStep));
  return run.id;
};

/**
 * Sends what failed again: the same message with the same number, to the
 * connection the automation uses now. The waits start from the beginning.
 */
export const retryRun = async (run: AutomationRun): Promise<boolean> => {
  const steps = await AutomationStep.findAll({ where: { run_id: run.id, status: ["failed", "retrying"] } });
  const counts = await Promise.all(
    steps.map(({ id, action, position }) =>
      AutomationStep.update(
        {
          status: "waiting",
          tries: 0,
          problem: null,
          next_attempt_at: new Date(),
          finished_at: null,
          action: run.automation?.actions[position] ?? action,
        },
        { where: { id, status: ["failed", "retrying"], ...isFree() } },
      ),
    ),
  );
  if (counts.every(([count]) => count === 0)) return false;
  await updateRun(run.id);
  wakeEngine();
  return true;
};
