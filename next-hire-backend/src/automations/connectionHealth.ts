import { Op } from "sequelize";
import { AutomationConnection, Notification, sequelize } from "../models";
import { canPass } from "./problems";
import type { ProblemCode, RunProblem, StepAttempt } from "./types";

/*
 * A receiver that is gone or refuses our key would otherwise be called for
 * every event, each time in vain. Its connection pauses itself, its owner hears
 * about it once, and what should be sent waits until they turn it on again.
 */

const FAILURES = 5;
/** A receiver that is only out of order for a while gets this long to recover. */
const PATIENCE = 24 * 60 * 60_000;

/** These say something about one message or about our pace, not about the connection. */
const NOT_ITS_FAULT: ProblemCode[] = ["rejected", "too_many", "already_there", "internal"];

/** Whether it tells something about the connection itself, so that its owner should look at it. */
export const isItsFault = ({ code }: RunProblem) => !NOT_ITS_FAULT.includes(code);

const isBroken = ({ failures, failing_since }: AutomationConnection, problem: RunProblem) => {
  if (problem.code === "gone") return true;
  if (failures < FAILURES) return false;
  return !canPass(problem) || Date.now() - new Date(failing_since!).getTime() >= PATIENCE;
};

export const IN_ORDER = { failures: 0, failing_since: null, paused_at: null, paused_by: null };

/** Remembers how the newest test went, for the state on the card. */
export const noteTest = (connection: AutomationConnection, { answer: _answer, ...attempt }: StepAttempt) =>
  connection.update({ last_test: attempt });

/** Remembers how a message went, and pauses the connection when it is broken. */
export const noteResult = async (connection: AutomationConnection, problem?: RunProblem) => {
  const { id } = connection;
  if (!problem) {
    if (connection.failures) await AutomationConnection.update(IN_ORDER, { where: { id } });
    return;
  }
  if (!isItsFault(problem)) return;
  await AutomationConnection.increment("failures", { where: { id } });
  await AutomationConnection.update({ failing_since: new Date() }, { where: { id, failing_since: { [Op.is]: null } } });
  const now = await AutomationConnection.findByPk(id);
  if (!now || !isBroken(now, problem)) return;
  await sequelize.transaction(async (transaction) => {
    // Several messages can fail at once. Only the first of them pauses it.
    const [count] = await AutomationConnection.update(
      { paused_at: new Date(), paused_by: problem },
      { where: { id, paused_at: { [Op.is]: null } }, transaction },
    );
    if (count === 0) return;
    await Notification.create(
      { user_id: now.created_by, title: `Paused: the connection "${now.name}"`, module: "connection", record_id: id },
      { transaction },
    );
  });
};
