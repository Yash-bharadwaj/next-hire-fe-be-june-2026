import { Op, type ModelStatic, type Transaction } from "sequelize";
import { Automation, AutomationEvent, AutomationRun, AutomationStep, Notification, sequelize } from "../models";
import type { RunStatus } from "../models/Automation";
import { logger } from "../utils/logger";
import { maySee } from "./access";
import { notDone, perform, type Done, type PutOff } from "./actions";
import { actAs } from "./actor";
import { eventsIn, findEvent, isModule, labelOf, type ModuleKey } from "./catalogue";
import { buildContext, checkConditions } from "./context";
import { canPass, isSkip } from "./problems";
import { forEachDue, type TimedStart } from "./timers";
import { TIME_UNITS, type Action, type AutomationContext } from "./types";

/**
 * How automation works, from change to action:
 *
 * 1. The recorder (recorder.ts) saves an event together with every change.
 * 2. `startRuns` finds the automations waiting for that event whose owner may
 *    see the record, checks their conditions, and saves a run for each, with a
 *    step for every action. For events that time brings about, timers.ts finds
 *    the records and `startTimed` does the rest.
 * 3. `takeStep` does one action (actions.ts). A problem that can pass is tried again later,
 *    any other waits for a person. An action can also wait for a yes, for the
 *    morning, or for the answer to a webhook before it.
 *
 * The database is the queue, so nothing is lost when the server stops, and
 * several servers can share the work: each claims a row for a short time, and
 * one that a stopped server left behind becomes free by itself. A webhook or an
 * email can therefore arrive twice in rare cases, a webhook always with the same
 * `webhook-id`. What is made inside the app is made once.
 *
 * What an automation does can be an event for others, but never for one that
 * led to it, so automations can't keep each other going.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** How often to look for work that nothing woke us for: retries, and what other servers left. */
const LOOK_EVERY = 15_000;
/** How often to see whether it is time for something. */
const LOOK_AT_TIME_EVERY = process.env.NODE_ENV === "test" ? 200 : MINUTE;
/** Longer than an action can take. */
const CLAIM_FOR = 2 * MINUTE;
const EVENTS_AT_ONCE = 20;
const STEPS_AT_ONCE = 10;
const KEEP_FOR = 30 * DAY;
/** How many automations can follow from each other. */
const LONGEST_CHAIN = 5;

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

const saveRun = async (
  automation: Automation,
  { module, record_id, event_id }: { module: ModuleKey; record_id: string; event_id?: string },
  context: AutomationContext,
  transaction: Transaction,
) => {
  const { checks, met } = checkConditions(module, automation, context);
  const run = await AutomationRun.create(
    {
      automation_id: automation.id,
      event_id,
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
};

const startRuns = async (event: AutomationEvent) => {
  const { module, record_id, visible_to } = event;
  const chain = event.chain ?? [];
  const allowed: Automation[] = [];
  if (isModule(module) && chain.length < LONGEST_CHAIN) {
    const types = (await eventsIn(event)).map(({ type }) => type);
    const automations = await Automation.findAll({
      where: { event_type: types, is_active: true, active_since: { [Op.lte]: event.created_at } },
    });
    for (const automation of automations) {
      if (chain.includes(automation.id)) continue;
      const owner = automation.created_by;
      const sees = visible_to ? visible_to.includes(owner) : await maySee(owner, module, record_id);
      if (sees) allowed.push(automation);
    }
  }
  const context =
    allowed.length > 0 && isModule(module)
      ? await buildContext(module, record_id, event.snapshot, event.changes)
      : undefined;

  await sequelize.transaction(async (transaction) => {
    for (const automation of allowed) {
      if (!context || !isModule(module)) break;
      await saveRun(automation, { module, record_id, event_id: event.id }, context, transaction);
    }
    await event.update({ status: "done", locked_until: null }, { transaction });
  });
};

const startTimed = async ({ automation, event, take }: TimedStart) => {
  const { module, record_id, snapshot, changes } = event;
  const context = await buildContext(module, record_id, snapshot, changes, automation.timing);
  await sequelize.transaction(async (transaction) => {
    if (await take(transaction)) await saveRun(automation, event, context, transaction);
  });
};

const awaitsAnswer = (action: Action) => action.kind === "webhook" && !!action.awaits_answer;

const startOf = ({ wait }: Action) => new Date(Date.now() + (wait ? wait.amount * TIME_UNITS[wait.unit] : 0));

const addSteps = (run: AutomationRun, automation: Automation, transaction?: Transaction, claimed = false) => {
  const first = automation.actions.findIndex(awaitsAnswer);
  return Promise.all(
    automation.actions.map((action, position) =>
      AutomationStep.create(
        {
          run_id: run.id,
          position,
          kind: action.kind,
          action,
          status: "waiting",
          attempts: [],
          // A test doesn't wait, except for an answer that later actions need.
          next_attempt_at: first >= 0 && position > first ? null : claimed ? new Date() : startOf(action),
          locked_until: claimed ? new Date(Date.now() + CLAIM_FOR) : null,
        },
        { transaction },
      ),
    ),
  );
};

/**
 * What the actions after a webhook do once it is over: they start when it was
 * answered, and are skipped when it never will be. After a failure they wait,
 * because someone can still retry it.
 */
const goOnAfter = async (step: AutomationStep, isTest: boolean, transaction: Transaction) => {
  if (!awaitsAnswer(step.action)) return;
  const isOver = step.status === "skipped" || (step.status === "failed" && isTest);
  if (step.status !== "done" && !isOver) return;
  const later = await AutomationStep.findAll({
    where: { run_id: step.run_id, position: { [Op.gt]: step.position }, status: "waiting", next_attempt_at: null },
    order: [["position", "ASC"]],
    transaction,
  });
  for (const next of later) {
    await next.update(
      isOver
        ? { status: "skipped", problem: { code: "not_reached" }, finished_at: new Date() }
        : { next_attempt_at: isTest ? new Date() : startOf(next.action) },
      { transaction },
    );
    if (!isOver && awaitsAnswer(next.action)) break;
  }
};

/** The run as a whole, from its steps. Those that wait for an answer say nothing about it. */
const statusOf = (steps: AutomationStep[]): RunStatus => {
  const has = (status: AutomationStep["status"]) =>
    steps.some((step) => step.status === status && (status !== "waiting" || step.next_attempt_at));
  const open = (["waiting", "retrying", "to_approve", "failed"] as const).find(has);
  return open ?? (steps.every((step) => step.status === "skipped") ? "skipped" : "done");
};

const updateRun = async (runId: string) => {
  const status = statusOf(
    await AutomationStep.findAll({ where: { run_id: runId }, attributes: ["status", "next_attempt_at"] }),
  );
  const isOver = status === "done" || status === "failed" || status === "skipped";
  await AutomationRun.update({ status, finished_at: isOver ? new Date() : null }, { where: { id: runId } });
};

const doAction = async (step: AutomationStep, run: AutomationRun): Promise<Done | PutOff> => {
  const automation = run.automation!;
  const { module } = (await findEvent(run.event_type)) ?? {};
  if (!module) return notDone("internal", `Unknown event ${run.event_type}`);
  if (!automation.is_active && !run.is_test) return notDone("turned_off");
  // Checked again on every attempt: a retry can be a day later.
  const wasDeleted = run.event?.action === "deleted";
  if (!wasDeleted && !(await maySee(automation.created_by, module, run.record_id))) return notDone("no_access");
  return perform({ step, run, automation, module });
};

/** Leaves a step for a person to decide on, who hears about it, or for later. */
const putOff = (step: AutomationStep, run: AutomationRun, { hold, until, request }: PutOff) =>
  sequelize.transaction(async (transaction) => {
    await step.update(
      {
        status: hold ? "to_approve" : "waiting",
        problem: { code: hold ?? "night" },
        next_attempt_at: until ?? null,
        locked_until: null,
        ...(request && { request }),
      },
      { transaction },
    );
    if (!hold) return;
    await Notification.create(
      {
        user_id: run.automation!.created_by,
        title: `Waits for your yes: ${run.automation!.name} (${run.record_label})`.slice(0, 500),
        module: "run",
        record_id: run.id,
      },
      { transaction },
    );
  });

/** Saves how a step went, together with what it makes inside the app. */
const saveStep = (step: AutomationStep, run: AutomationRun, { attempt, retryAfter, request, store, answer }: Done) => {
  const { problem } = attempt;
  const wait = retryDelays().at(step.tries);
  const isTriedAgain = !!problem && canPass(problem) && !run.is_test && wait !== undefined;
  const statusAfter = (): AutomationStep["status"] => {
    if (!problem) return "done";
    if (isSkip(problem)) return "skipped";
    return isTriedAgain ? "retrying" : "failed";
  };
  const values = {
    status: statusAfter(),
    ...(request && { request }),
    attempts: [...step.attempts, attempt],
    tries: step.tries + 1,
    problem: problem ?? null,
    // The receiver may ask for more time, but not for more than a day.
    next_attempt_at: isTriedAgain ? new Date(Date.now() + Math.min(Math.max(wait, retryAfter ?? 0), DAY)) : null,
    locked_until: null,
    finished_at: isTriedAgain ? null : new Date(),
  };
  const automation = run.automation!;
  const actor = { userId: automation.created_by, chain: [...(run.event?.chain ?? []), automation.id] };
  return actAs(actor, () =>
    sequelize.transaction(async (transaction) => {
      await store?.(transaction);
      await step.update(values, { transaction });
      if (answer) {
        const context = { ...run.context, answer: { ...run.context.answer, ...answer } };
        await run.update({ context }, { transaction });
      }
      await goOnAfter(step, run.is_test, transaction);
    }),
  );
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
  const failed = (error: Error) => {
    logger.error(`Automation step ${step.id} failed`, error);
    return notDone("internal");
  };
  const result = await doAction(step, run).catch(failed);
  if (!("attempt" in result)) await putOff(step, run, result);
  else {
    await saveStep(step, run, result).catch(async (error) => {
      if (!result.store) throw error;
      await step.reload();
      await saveStep(step, run, failed(error));
    });
  }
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
  await Notification.destroy({ where: old });
};

let isStarted = false;
let isWorking = false;
let isWokenAgain = false;
let lookTimer: NodeJS.Timeout | undefined;
let lastCleanUp = 0;
let lastLookAtTime = 0;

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
      if (Date.now() - lastLookAtTime > LOOK_AT_TIME_EVERY) {
        lastLookAtTime = Date.now();
        await forEachDue(startTimed);
      }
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
  const context = await buildContext(module, record_id, event.snapshot, event.changes, automation.timing);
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
  await addSteps(run, automation, undefined, true);
  // One round, and another for what each awaited answer lets start.
  for (let round = 0; round <= automation.actions.length; round++) {
    const ready = await AutomationStep.findAll({
      where: { run_id: run.id, status: "waiting", next_attempt_at: { [Op.ne]: null } },
    });
    if (ready.length === 0) break;
    await Promise.all(ready.map(takeStep));
  }
  return run.id;
};

/** What the owner decided about an action that waited for them. False: somebody was first. */
export const decideStep = async (step: AutomationStep, run: AutomationRun, isYes: boolean): Promise<boolean> => {
  const isDecided = await sequelize.transaction(async (transaction) => {
    const [count] = await AutomationStep.update(
      isYes
        ? { status: "waiting", problem: null, approved_at: new Date(), next_attempt_at: new Date() }
        : { status: "skipped", problem: { code: "declined" }, finished_at: new Date() },
      { where: { id: step.id, status: "to_approve" }, transaction },
    );
    if (count === 0) return false;
    await step.reload({ transaction });
    await goOnAfter(step, run.is_test, transaction);
    return true;
  });
  if (isDecided) {
    await updateRun(run.id);
    wakeEngine();
  }
  return isDecided;
};

/**
 * Does what failed again. A webhook sends the same message with the same number,
 * to the connection the automation uses now, and so does an email that a person
 * said yes to. Anything else is made anew. The waits start from the beginning.
 */
export const retryRun = async (run: AutomationRun): Promise<boolean> => {
  const steps = await AutomationStep.findAll({ where: { run_id: run.id, status: ["failed", "retrying"] } });
  const counts = await Promise.all(
    steps.map(({ id, action, position, kind, approved_at }) =>
      AutomationStep.update(
        {
          ...(kind !== "webhook" && !approved_at && { request: null }),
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
