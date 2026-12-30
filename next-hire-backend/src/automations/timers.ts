import { Op, UniqueConstraintError, type Transaction } from "sequelize";
import { AutomationTimer, type Automation } from "../models";
import { logger } from "../utils/logger";
import { inCompanyOfUser } from "../access/viewer";
import { maySee } from "./access";
import { findActive } from "./agentTriggers";
import { EVENTS, MODULES, plainFields, type EventDefinition, type TimedEvent } from "./catalogue";
import { TIME_UNITS, type RecordedChanges, type Timing } from "./types";

/**
 * Finds the records whose time has come, for automations such as "one day
 * before an interview" or "a submission keeps the same status for three days".
 * Nothing is planned ahead, so a date that moves or a record that is closed in
 * the meantime needs no care: what counts is how things are when it is time.
 */

/** What came up while the server was down still counts when it is not older than this. */
const CATCH_UP = 3 * TIME_UNITS.days;
/** How often to see whether the owner has got access to a record by now. */
const LOOK_AGAIN_AFTER = TIME_UNITS.hours;

interface Due {
  id: string;
  moment: Date;
  expires_at: Date;
}

/** The records for which it is time, whoever may see them. */
const findDue = async (
  { module, time }: EventDefinition & { time: TimedEvent },
  { amount, unit, direction }: Timing,
  activeSince: Date,
): Promise<Due[]> => {
  const now = Date.now();
  const distance = amount * TIME_UNITS[unit];
  // Before a date, it is time until the date itself: better at short notice than not at all.
  // After it, only what comes up from now on, not everything that ever happened.
  const [from, to] =
    direction === "before"
      ? [now, now + distance]
      : [Math.max(activeSince.getTime(), now - CATCH_UP) - distance, now - distance];
  const rows = (await MODULES[module].model.findAll({
    where: {
      status: time.statuses,
      [time.since]: { ...(time.readLater ? {} : { [Op.gt]: new Date(from) }), [Op.lte]: new Date(to) },
    },
    attributes: ["id", time.since],
  })) as { get: (name: string) => unknown }[];
  const later = await time.readLater?.(rows.map((row) => row.get("id") as string));

  return rows.flatMap((row) => {
    const id = row.get("id") as string;
    const moment = Math.max(new Date(row.get(time.since) as string).getTime(), later?.get(id)?.getTime() ?? 0);
    if (moment <= from || moment > to) return [];
    const expires_at = direction === "before" ? moment : moment + distance + CATCH_UP;
    return [{ id, moment: new Date(moment), expires_at: new Date(expires_at) }];
  });
};

export interface TimedStart {
  automation: Automation;
  event: {
    module: EventDefinition["module"];
    record_id: string;
    snapshot: Record<string, unknown>;
    changes: RecordedChanges;
  };
  /** Marks the moment as handled. False when another server was first. */
  take: (transaction: Transaction) => Promise<boolean>;
}

const keyOf = (id: string, moment: Date) => `${id} ${moment.getTime()}`;

/** Another server that marks the same moment first is no problem. */
const ignoreTaken = (error: unknown) => {
  if (!(error instanceof UniqueConstraintError)) throw error;
};

const startsOf = async (automation: Automation, event: EventDefinition & { time: TimedEvent }) => {
  if (!automation.timing || !automation.active_since) return [];
  const due = await findDue(event, automation.timing, automation.active_since);
  if (due.length === 0) return [];
  const mine = { automation_id: automation.id, event_type: event.type };
  const known = new Map(
    (await AutomationTimer.findAll({ where: mine })).map((timer) => [keyOf(timer.record_id, timer.moment), timer]),
  );

  const starts: TimedStart[] = [];
  for (const { id, moment, expires_at } of due) {
    const timer = known.get(keyOf(id, moment));
    if (timer && (!timer.look_again_at || timer.look_again_at > new Date())) continue;

    const mark = async (look_again_at: Date | null, transaction?: Transaction): Promise<boolean> => {
      if (!timer) {
        await AutomationTimer.create({ ...mine, record_id: id, moment, look_again_at, expires_at }, { transaction });
        return true;
      }
      const where = { id: timer.id, look_again_at: timer.look_again_at };
      const [count] = await AutomationTimer.update({ look_again_at }, { where, transaction });
      return count === 1;
    };

    if (!(await maySee(automation.created_by, event.module, id))) {
      await mark(new Date(Date.now() + LOOK_AGAIN_AFTER)).catch(ignoreTaken);
      continue;
    }
    const record = await MODULES[event.module].model.findByPk(id);
    if (!record) continue;
    const snapshot = plainFields(event.module, (name) => record.get(name));
    starts.push({
      automation,
      event: { module: event.module, record_id: id, snapshot, changes: {} },
      take: (transaction) => mark(null, transaction),
    });
  }
  return starts;
};

/** Everything that time has to start now, one automation after the other. */
export const forEachDue = async (start: (due: TimedStart) => Promise<void>) => {
  await AutomationTimer.destroy({ where: { expires_at: { [Op.lt]: new Date() } } });
  const timed = new Map(EVENTS.flatMap((event) => (event.time ? [[event.type, { ...event, time: event.time }]] : [])));
  const automations = await findActive({ event_type: [...timed.keys()] });
  for (const automation of automations) {
    try {
      await inCompanyOfUser(automation.created_by, async () => {
        for (const due of await startsOf(automation, timed.get(automation.event_type)!)) {
          await start(due).catch(ignoreTaken);
        }
      });
    } catch (error) {
      logger.error(`Automation ${automation.id}: could not look at the time`, error);
    }
  }
};
