import { col, fn } from "sequelize";
import { Automation, AutomationRun, AutomationStep, type AutomationTemplate } from "../models";
import type { RunStatus } from "../models/Automation";
import { CHOICES } from "./choices";
import type { ActionKind, AgentContent } from "./types";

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

/** How many days runs are kept, and results look back. */
const DAYS_KEPT = 30;
const DAY = 86_400_000;
/** More than anyone's agent does in that time. See AUTOMATION_AI_PER_DAY. */
const MOST_ROWS = 10_000;

/** Answered before the app counted what the AI uses, or by a model without a known price. */
const hasUnknownCost = ({ status, attempts }: AutomationStep) => {
  const used = attempts.flatMap(({ ai }) => ai ?? []);
  return used.some(({ cost }) => cost === null) || (status === "done" && used.length === 0);
};

/** How an agent did in the days that runs are kept. Tests don't count. */
export const agentResultsOf = async ({ id, created_by, content }: AutomationTemplate, hourlyCost: number | null) => {
  const rows = await AutomationStep.findAll({
    where: { kind: "agent", status: ["done", "failed"], action: { agent_id: id } },
    attributes: ["status", "finished_at", "attempts"],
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
  const answered = rows.filter(({ status }) => status === "done");
  const times = answered.flatMap(({ attempts }) => attempts.at(-1)?.ms ?? []);
  const { minutes_saved = MINUTES.get("agent") ?? 0 } = (content as AgentContent).parameters ?? {};
  const saved_minutes = answered.length * minutes_saved;
  const costs = rows.flatMap(({ attempts }) => attempts.flatMap(({ ai }) => ai ?? [])).map(({ cost }) => cost);
  const today = Math.floor(Date.now() / DAY);
  const by_day = Array.from({ length: DAYS_KEPT }, () => 0);
  for (const { finished_at } of rows) {
    const ago = finished_at ? today - Math.floor(finished_at.getTime() / DAY) : DAYS_KEPT;
    if (ago < DAYS_KEPT) by_day[DAYS_KEPT - 1 - ago] += 1;
  }
  return {
    done: answered.length,
    failed: rows.length - answered.length,
    average_ms: times.length ? Math.round(times.reduce((sum, ms) => sum + ms, 0) / times.length) : null,
    last_used: rows[0]?.finished_at ?? null,
    saved_minutes,
    /** What that time is worth. Only when the owner said what an hour costs. */
    saved_cost: hourlyCost === null ? null : (saved_minutes / 60) * hourlyCost,
    /** What the AI cost, by the prices of Google. */
    ai_cost: costs.reduce<number>((sum, cost) => sum + (cost ?? 0), 0),
    /** Tasks that this leaves out. */
    without_cost: rows.filter(hasUnknownCost).length,
    /** What it did on each day, today last. */
    by_day,
  };
};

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
