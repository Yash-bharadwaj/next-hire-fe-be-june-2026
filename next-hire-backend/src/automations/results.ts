import { col, fn } from "sequelize";
import { AutomationRun, AutomationStep } from "../models";
import type { RunStatus } from "../models/Automation";
import { CHOICES } from "./choices";
import type { ActionKind } from "./types";

/** What an automation did in the days that runs are kept. Tests don't count. */
export interface Results {
  /** Events that met its conditions. */
  ran: number;
  done: number;
  failed: number;
  /** Events that didn't meet its conditions. */
  not_met: number;
  /** Actions that were done. */
  actions: number;
  /** About how long a person would have taken for those. */
  saved_minutes: number;
}

const MINUTES = new Map(CHOICES.actions.map(({ key, minutes }) => [key, minutes]));

/** Counts for all of these automations at once, and gives back how to read one. */
export const resultsOf = async (ids: string[]): Promise<(id: string) => Results> => {
  const where = { automation_id: ids, is_test: false };
  const [runs, actions] = (await Promise.all([
    AutomationRun.findAll({
      where,
      attributes: ["automation_id", "status", [fn("COUNT", col("id")), "count"]],
      group: ["automation_id", "status"],
      raw: true,
    }),
    AutomationStep.findAll({
      where: { status: "done" },
      attributes: [
        [col("run.automation_id"), "automation_id"],
        "kind",
        [fn("COUNT", col("AutomationStep.id")), "count"],
      ],
      include: [{ model: AutomationRun, as: "run", attributes: [], required: true, where }],
      group: ["run.automation_id", "AutomationStep.kind"],
      raw: true,
    }),
  ])) as unknown as [
    { automation_id: string; status: RunStatus; count: number | string }[],
    { automation_id: string; kind: ActionKind; count: number | string }[],
  ];
  return (id) => {
    const own = runs.filter(({ automation_id }) => automation_id === id);
    const did = actions.filter(({ automation_id }) => automation_id === id);
    const countOf = (rows: { count: number | string }[]) => rows.reduce((sum, { count }) => sum + Number(count), 0);
    const withStatus = (wanted: RunStatus) => countOf(own.filter(({ status }) => status === wanted));
    return {
      ran: countOf(own) - withStatus("not_met"),
      done: withStatus("done"),
      failed: withStatus("failed"),
      not_met: withStatus("not_met"),
      actions: countOf(did),
      saved_minutes: did.reduce((sum, { kind, count }) => sum + Number(count) * (MINUTES.get(kind) ?? 0), 0),
    };
  };
};
