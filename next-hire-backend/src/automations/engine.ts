import { literal, Op, type ModelStatic, type Transaction } from "sequelize";
import { acrossCompanies } from "../config/company";
import { currentDatabase, DATABASES, inDatabase, perDatabase } from "../config/database";
import {
  AgentReport,
  Automation,
  AutomationCounter,
  AutomationEvent,
  AutomationRun,
  AutomationConnection,
  AutomationStep,
  IncomingMessage,
  Notification,
  sequelize,
} from "../models";
import type { AutomationEventAttributes, RunStatus } from "../models/Automation";
import { logger } from "../utils/logger";
import { inCompanyOfUser } from "../access/viewer";
import { maySee, contextFor } from "./access";
import { namesOf, notDone, perform, type Done, type PutOff } from "./actions";
import { actAs } from "./actor";
import { IN_ORDER } from "./connectionHealth";
import { eventsIn, findEvent, isModule, labelOf, mainEvent, type ModuleKey } from "./catalogue";
import { buildContext, checkConditions, withTiming } from "./context";
import { canPass, isSkip } from "./problems";
import type { SampleEvent } from "./sample";
import { fetchDue } from "./fetching";
import { closeLostUsage, removeOldUsage } from "../ai/limits";
import { lookForModels } from "../ai/modelWatch";
import { prepareDue } from "../ai/searchData";
import { syncDue } from "../services/calendar/interviews";
import { forEachDue, type TimedStart } from "./timers";
import { awaitsAnswer, connectionIdOf, TIME_UNITS, type Action, type AutomationContext } from "./types";

/**
 * How automation works, from change to action:
 *
 * 1. The recorder (recorder.ts) saves an event together with every change.
 * 2. `startRuns` numbers the event, finds the automations waiting for that event whose owner may
 *    see the record, checks their conditions, and saves a run for each, with a
 *    step for every action. For events that time brings about, timers.ts finds
 *    the records and `startTimed` does the rest, with an event of its own.
 * 3. `takeStep` does one action (actions.ts). A problem that can pass is tried again later,
 *    any other waits for a person. An action can also wait for a yes, for the
 *    morning, for a paused connection, or for the answer to a webhook or of an
 *    AI agent before it.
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
const LOOK_AT_TIME_EVERY = process.env.NODE_ENV === "test" ? 200 : 50_000;
/** Longer than an action can take. */
const CLAIM_FOR = 2 * MINUTE;
const EVENTS_AT_ONCE = 20;
const STEPS_AT_ONCE = 10;
const KEEP_FOR = 30 * DAY;
/** An action can wait for a year. What is still open long after that never ends by itself, such as one for a connection that stays paused. */
const KEEP_OPEN_FOR = 400 * DAY;
const CLEAN_UP_EVERY = process.env.NODE_ENV === "test" ? 200 : DAY;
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

/** Gives out the next numbers, and tells the first of them. */
const takeNumbers = async (name: AutomationCounter["name"], count: number, transaction: Transaction) => {
  // Holds the row until the transaction ends, so nobody else gets the same.
  await AutomationCounter.increment({ value: count }, { where: { name }, transaction });
  const counter = await AutomationCounter.findByPk(name, { transaction, rejectOnEmpty: true });
  return counter.value - count + 1;
};

/** A run of an automation with a step for each action, ready to be saved. */
const planRun = async (
  automation: Automation,
  { module, record_id }: { module: ModuleKey; record_id: string },
  context: AutomationContext,
  isTest = false,
) => {
  const { checks, met } = checkConditions(module, automation, context);
  const goesOn = met || isTest;
  const run = AutomationRun.build({
    automation_id: automation.id,
    event_type: automation.event_type,
    record_id,
    record_label: labelOf(module, context),
    is_test: isTest,
    status: goesOn ? "waiting" : "not_met",
    context,
    checks,
    finished_at: goesOn ? null : new Date(),
  });
  const names = goesOn
    ? await Promise.all(automation.actions.map((action) => namesOf(action, { run, automation })))
    : [];
  return async (eventId: string, transaction: Transaction) => {
    await run.set({ event_id: eventId }).save({ transaction });
    if (goesOn) await addSteps(run, automation, names, transaction);
    return run;
  };
};

const startRuns = async (event: AutomationEvent) => {
  const { module, record_id, visible_to } = event;
  const chain = event.chain ?? [];
  const events = isModule(module) ? await eventsIn(event) : [];
  const allowed: Automation[] = [];
  if (chain.length < LONGEST_CHAIN) {
    const automations = await Automation.findAll({
      where: {
        event_type: events.map(({ type }) => type),
        is_active: true,
        active_since: { [Op.lte]: event.created_at },
      },
    });
    for (const automation of automations) {
      if (chain.includes(automation.id) || !isModule(module)) continue;
      const owner = automation.created_by;
      const sees = visible_to ? visible_to.includes(owner) : await maySee(owner, module, record_id);
      if (sees) allowed.push(automation);
    }
  }
  const context = isModule(module) ? await buildContext(module, record_id, event.snapshot, event.changes) : undefined;
  const plans =
    context && isModule(module)
      ? await Promise.all(
          allowed.map(async (automation) =>
            inCompanyOfUser(automation.created_by, async () =>
              planRun(automation, { module, record_id }, await contextFor(automation.created_by, context)),
            ),
          ),
        )
      : [];

  await sequelize.transaction(async (transaction) => {
    await event.update(
      {
        number: await takeNumbers("event", 1, transaction),
        event_type: mainEvent(events)?.type,
        record_label: context && isModule(module) ? labelOf(module, context) : null,
        status: "done",
        locked_until: null,
      },
      { transaction },
    );
    for (const save of plans) await save(event.id, transaction);
  });
};

type Started = Pick<AutomationEvent, "record_id" | "changes" | "snapshot"> & { module: ModuleKey };

/** Saves an event that no change in the app brought about, and that one automation is there for. */
const addEvent = async (
  automation: Automation,
  { module, record_id, changes, snapshot }: Started,
  more: Pick<AutomationEventAttributes, "source" | "action" | "actor_id">,
  context: AutomationContext,
  transaction: Transaction,
) =>
  AutomationEvent.create(
    {
      ...more,
      number: await takeNumbers("event", 1, transaction),
      event_type: automation.event_type,
      record_label: labelOf(module, context),
      module,
      record_id,
      changes,
      snapshot,
      status: "done",
    },
    { transaction },
  );

const startTimed = async ({ automation, event, take }: TimedStart) => {
  const { module, record_id, snapshot, changes } = event;
  const all = await buildContext(module, record_id, snapshot, changes, automation.timing);
  const context = await contextFor(automation.created_by, all);
  const save = await planRun(automation, event, context);
  await sequelize.transaction(async (transaction) => {
    if (!(await take(transaction))) return;
    const { id } = await addEvent(automation, event, { source: "time", action: "timed" }, context, transaction);
    await save(id, transaction);
  });
};

const startOf = ({ wait }: Action) => new Date(Date.now() + (wait ? wait.amount * TIME_UNITS[wait.unit] : 0));

type Names = Awaited<ReturnType<typeof namesOf>>;

const addSteps = async (run: AutomationRun, automation: Automation, names: Names[], transaction: Transaction) => {
  const { actions } = automation;
  const first = actions.findIndex(awaitsAnswer);
  const number = await takeNumbers("output", actions.length, transaction);
  // A test is done here and now, so it waits for nothing but an answer that later actions need.
  const startsAt = (action: Action) => (run.is_test ? new Date() : startOf(action));
  await AutomationStep.bulkCreate(
    actions.map((action, position) => ({
      number: number + position,
      run_id: run.id,
      position,
      kind: action.kind,
      action,
      ...names[position],
      status: "waiting" as const,
      attempts: [],
      next_attempt_at: first >= 0 && position > first ? null : startsAt(action),
      locked_until: run.is_test ? new Date(Date.now() + CLAIM_FOR) : null,
    })),
    { transaction },
  );
};

/**
 * What the actions after a webhook or agent do once it is over: they start when
 * it was answered, and are skipped when it never will be. After a failure they wait,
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

/** Sets the status of a run after one of its steps changed. */
const updateRun = (runId: string) =>
  sequelize.transaction(async (transaction) => {
    // Steps can end at the same moment. One after the other, or the last to write may not know of the other.
    await AutomationRun.findByPk(runId, { attributes: ["id"], transaction, lock: transaction.LOCK.UPDATE });
    const steps = await AutomationStep.findAll({
      where: { run_id: runId },
      attributes: ["status", "next_attempt_at"],
      transaction,
    });
    const status = statusOf(steps);
    const isOver = status === "done" || status === "failed" || status === "skipped";
    await AutomationRun.update(
      { status, finished_at: isOver ? new Date() : null },
      { where: { id: runId }, transaction },
    );
  });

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
const putOff = (step: AutomationStep, run: AutomationRun, { hold, until, why, request }: PutOff) =>
  sequelize.transaction(async (transaction) => {
    await step.update(
      {
        status: hold ? "to_approve" : "waiting",
        problem: { code: hold ?? why ?? "night" },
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
  if (run?.automation) await inCompanyOfUser(run.automation.created_by, () => doStep(step, run));
};

const doStep = async (step: AutomationStep, run: AutomationRun) => {
  // Someone may have changed the connection, or the job may have another recruiter by now.
  await step.update(await namesOf(step.action, { run, automation: run.automation! }));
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
  const before = (time: number) => ({ [Op.lt]: new Date(Date.now() - time) });
  const old = { created_at: before(KEEP_FOR) };
  // From when it was over, so an action that waits for months is still done, and its result can be read.
  await AutomationRun.destroy({
    where: { [Op.or]: [{ finished_at: before(KEEP_FOR) }, { created_at: before(KEEP_OPEN_FOR) }] },
  });
  const inUse = literal("(SELECT event_id FROM automation_runs WHERE event_id IS NOT NULL)");
  await AutomationEvent.destroy({ where: { ...old, id: { [Op.notIn]: inUse } } });
  await IncomingMessage.destroy({ where: old });
  await Notification.destroy({ where: old });
  await AgentReport.destroy({ where: old });
  await removeOldUsage();
};

interface Rounds {
  working?: Promise<void>;
  isWokenAgain: boolean;
  lastCleanUp: number;
  lastLookAtTime: number;
  lastCalendarSync: number;
  lastCareForAi: number;
}

let isStarted = false;
let lookTimer: NodeJS.Timeout | undefined;
/** Each database is looked after on its own, so that neither waits for the other. */
const roundsOf = perDatabase<Rounds>(() => ({
  isWokenAgain: false,
  lastCleanUp: 0,
  lastLookAtTime: 0,
  lastCalendarSync: 0,
  lastCareForAi: 0,
}));

const workUntilDone = async () => {
  const rounds = roundsOf();
  do rounds.isWokenAgain = false;
  while ((await workOnce()) || rounds.isWokenAgain);
};

/** Not at every look, because hardly ever anything is left over. */
const syncCalendars = async () => {
  const rounds = roundsOf();
  if (Date.now() - rounds.lastCalendarSync < LOOK_AT_TIME_EVERY) return;
  rounds.lastCalendarSync = Date.now();
  await syncDue();
};

/** What the AI needs from time to time: its books in order, search data of new and changed candidates, and the newest models. */
const lookAfterAi = async () => {
  const rounds = roundsOf();
  if (Date.now() - rounds.lastCareForAi < LOOK_AT_TIME_EVERY) return;
  rounds.lastCareForAi = Date.now();
  await closeLostUsage();
  await Promise.all([prepareDue(), lookForModels()]);
};

const lookForWork = async () => {
  const rounds = roundsOf();
  try {
    if (Date.now() - rounds.lastLookAtTime > LOOK_AT_TIME_EVERY) {
      rounds.lastLookAtTime = Date.now();
      await forEachDue(startTimed);
    }
    // The others don't wait for a slow system. What it brings starts automations too.
    const fetching = Promise.all([fetchDue(), syncCalendars(), lookAfterAi()]);
    await workUntilDone();
    await fetching;
    await workUntilDone();
    if (Date.now() - rounds.lastCleanUp > CLEAN_UP_EVERY) {
      rounds.lastCleanUp = Date.now();
      await removeOld();
    }
  } catch (error) {
    logger.error(`Automation engine: could not look for work in the ${currentDatabase()} database`, error);
  } finally {
    rounds.working = undefined;
  }
};

/**
 * Looks for work in this database now, and is over when there is none left.
 * Does nothing outside the server, such as in a script.
 */
export const wakeEngine = async (): Promise<void> => {
  if (!isStarted) return;
  const rounds = roundsOf();
  if (rounds.working) rounds.isWokenAgain = true;
  // Whoever woke it, the work is that of everybody.
  else rounds.working = acrossCompanies(lookForWork);
  await rounds.working;
};

/** The same in every database. */
export const wakeAll = async (): Promise<void> => {
  await Promise.all(DATABASES.map((database) => inDatabase(database, wakeEngine)));
};

export const startEngine = () => {
  isStarted = true;
  lookTimer = setInterval(() => void wakeAll(), process.env.NODE_ENV === "test" ? 100 : LOOK_EVERY);
  void wakeAll();
};

export const stopEngine = () => {
  isStarted = false;
  clearInterval(lookTimer);
};

/** Does everything right away, whether or not the conditions are met, and never again by itself. */
export const runTest = async (automation: Automation, event: SampleEvent) => {
  const context = withTiming(event.context, automation.timing);
  const save = await planRun(automation, event, context, true);
  const run = await sequelize.transaction(async (transaction) => {
    const how = { source: "test", action: event.action, actor_id: automation.created_by } as const;
    const { id } = await addEvent(automation, event, how, context, transaction);
    return save(id, transaction);
  });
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
export const decideStep = async (
  step: AutomationStep,
  run: AutomationRun,
  isYes: boolean,
  /** What to send instead, when they changed it first. */
  edited?: AutomationStep["request"],
): Promise<boolean> => {
  const isDecided = await sequelize.transaction(async (transaction) => {
    const [count] = await AutomationStep.update(
      isYes
        ? {
            status: "waiting",
            problem: null,
            approved_at: new Date(),
            next_attempt_at: new Date(),
            ...(edited && { request: edited }),
          }
        : { status: "skipped", problem: { code: "declined" }, finished_at: new Date() },
      { where: { id: step.id, status: "to_approve" }, transaction },
    );
    if (count === 0) return false;
    // The bell told them once for each action that waits.
    const notice = await Notification.findOne({
      where: { user_id: run.automation!.created_by, module: "run", record_id: run.id },
      transaction,
    });
    await notice?.destroy({ transaction });
    await step.reload({ transaction });
    await goOnAfter(step, run.is_test, transaction);
    return true;
  });
  if (isDecided) {
    await updateRun(run.id);
    void wakeEngine();
  }
  return isDecided;
};

/** Changes steps that no server is busy with. False: there was nothing left to change. */
const changeSteps = async (steps: AutomationStep[], changesOf: (step: AutomationStep) => Partial<AutomationStep>) => {
  const counts = await Promise.all(
    steps.map((step) =>
      AutomationStep.update(changesOf(step), { where: { id: step.id, status: step.status, ...isFree() } }),
    ),
  );
  if (counts.every(([count]) => count === 0)) return false;
  await Promise.all([...new Set(steps.map(({ run_id }) => run_id))].map(updateRun));
  void wakeEngine();
  return true;
};

/**
 * Does what failed again. A webhook sends the same message with the same number,
 * to the connection the automation uses now, and so does an email that a person
 * said yes to. Anything else is made anew. The waits start from the beginning.
 */
export const retrySteps = (steps: AutomationStep[], automation: Automation) =>
  changeSteps(
    steps.filter(({ status }) => status === "failed" || status === "retrying"),
    ({ action, position, kind, approved_at }) => ({
      ...(kind !== "webhook" && !approved_at && { request: null }),
      status: "waiting",
      tries: 0,
      problem: null,
      next_attempt_at: new Date(),
      finished_at: null,
      action: automation.actions[position] ?? action,
    }),
  );

const isPlanned = ({ status, next_attempt_at }: AutomationStep) =>
  (status === "waiting" || status === "retrying") && !!next_attempt_at;

/** Does an action that waits for its time right away, also at night: a person decided so. */
export const runStepNow = (step: AutomationStep) =>
  changeSteps([step].filter(isPlanned), ({ action }) => ({
    action: action.kind === "email" ? { ...action, at_night: true } : action,
    problem: null,
    next_attempt_at: new Date(),
  }));

/** Turns a connection on again, and sends what waited for it. Tells how much that was. */
export const resumeConnection = async (connection: AutomationConnection): Promise<number> => {
  await connection.update(IN_ORDER);
  const waiting = await AutomationStep.findAll({
    where: { kind: ["webhook", "call"], status: "waiting", next_attempt_at: { [Op.ne]: null } },
    include: [
      {
        model: AutomationRun,
        as: "run",
        required: true,
        attributes: ["id"],
        include: [
          {
            model: Automation,
            as: "automation",
            required: true,
            attributes: ["id"],
            where: { created_by: connection.created_by },
          },
        ],
      },
    ],
  });
  const own = waiting.filter(
    ({ action, problem }) => problem?.code === "paused" && connectionIdOf(action) === connection.id,
  );
  await changeSteps(own, () => ({ problem: null, next_attempt_at: new Date() }));
  return own.length;
};

/** Leaves out an action that waits, and those that need its answer. */
export const cancelStep = async (step: AutomationStep, run: AutomationRun): Promise<boolean> => {
  const isCancelled = await sequelize.transaction(async (transaction) => {
    const [count] = await AutomationStep.update(
      { status: "skipped", problem: { code: "cancelled" }, next_attempt_at: null, finished_at: new Date() },
      { where: { id: step.id, status: ["waiting", "retrying"], ...isFree() }, transaction },
    );
    if (count === 0) return false;
    await step.reload({ transaction });
    await goOnAfter(step, run.is_test, transaction);
    return true;
  });
  if (isCancelled) await updateRun(run.id);
  return isCancelled;
};
