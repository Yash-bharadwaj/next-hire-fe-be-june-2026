import { QueryTypes } from "sequelize";
import type { Migration } from ".";
import { sequelize, Submission } from "../models";

/** What the history said about an application that the candidate took back, while it was stored as rejected. */
const TAKEN_BACK = "Withdrawn by the candidate";

/** Postgres keeps the statuses in a type of its own. SQLite takes any text. */
const allowStatus = async () => {
  if (sequelize.getDialect() !== "postgres") return;
  const [column] = await sequelize.query<{ udt_name: string; data_type: string }>(
    `SELECT udt_name, data_type FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'submissions' AND column_name = 'status'`,
    { type: QueryTypes.SELECT },
  );
  if (column?.data_type !== "USER-DEFINED") return;
  await sequelize.query(`ALTER TYPE "${column.udt_name}" ADD VALUE IF NOT EXISTS 'withdrawn'`);
};

/**
 * An application that was withdrawn has a status of its own. Those from before
 * were stored as rejected, and only their history knew better. One that the team
 * moved on afterwards stays where it is.
 */
export const withdrawnSubmissions: Migration = {
  id: "0041-withdrawn-submissions",
  up: async () => {
    await allowStatus();
    const rejected = await Submission.findAll({
      where: { status: "rejected" },
      attributes: ["id", "status_history"],
    });
    for (const submission of rejected) {
      const history = submission.status_history ?? [];
      const last = history.at(-1);
      if (last?.to !== "rejected" || last.notes !== TAKEN_BACK) continue;
      // Nothing happened today, so the dates stay and no event starts.
      await submission.update(
        { status: "withdrawn", status_history: [...history.slice(0, -1), { ...last, to: "withdrawn" }] },
        { hooks: false, silent: true },
      );
    }
  },
};
