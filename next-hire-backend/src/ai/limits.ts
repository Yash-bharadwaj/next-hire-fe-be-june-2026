import { Op, QueryTypes, type Transaction } from "sequelize";
import { AiSettings, AiUsage, sequelize, type Company } from "../models";
import type { AiLimits } from "../models/Ai";
import { todayFor } from "../services/companies";
import type { Choice } from "./choices";
import { AiError, type FeatureKey, type LimitKey } from "./types";

/** What a company may use until someone changes it. Enough to work with, and no surprise if something goes wrong. */
export const USUAL_LIMITS: AiLimits = {
  month_tokens: null,
  month_cost: 50,
  day_tokens: null,
  day_cost: null,
  person_tokens: null,
  person_cost: null,
};

export const limitsOf = async (companyId: string): Promise<AiSettings> => {
  const [settings] = await AiSettings.findOrCreate({
    where: { company_id: companyId },
    defaults: { company_id: companyId, ...USUAL_LIMITS },
  });
  return settings;
};

export type Used = Record<LimitKey, number>;

interface UsedFor {
  userId?: string | null;
  feature?: FeatureKey | null;
  /** Leaves out what is still running, which counts with the most that it can use otherwise. */
  isDone?: boolean;
}

/** What a company used until now, for each limit. */
export const usedBy = async (
  company: Company,
  { userId = null, feature = null, isDone = false }: UsedFor = {},
  transaction?: Transaction,
): Promise<Used> => {
  const today = todayFor(company);
  const tokens = "input_tokens + output_tokens";
  const sum = (what: string, when = "") => `COALESCE(SUM(${when ? `CASE WHEN ${when} THEN ${what} END` : what}), 0)`;
  const parts: Record<LimitKey, string> = {
    month_tokens: sum(tokens),
    month_cost: sum("cost"),
    day_tokens: sum(tokens, "day = :today"),
    day_cost: sum("cost", "day = :today"),
    person_tokens: sum(tokens, "day = :today AND user_id = :userId"),
    person_cost: sum("cost", "day = :today AND user_id = :userId"),
    feature_tokens: sum(tokens, "feature = :feature"),
    feature_cost: sum("cost", "feature = :feature"),
    our_key: sum("cost", "with_our_key"),
  };
  const [row] = await sequelize.query<Record<LimitKey, string | number>>(
    `SELECT ${Object.entries(parts)
      .map(([name, part]) => `${part} AS ${name}`)
      .join(", ")}
     FROM ai_usage WHERE company_id = :companyId AND day >= :month ${isDone ? "AND status <> 'running'" : ""}`,
    {
      replacements: { companyId: company.id, month: `${today.slice(0, 7)}-01`, today, userId, feature },
      type: QueryTypes.SELECT,
      transaction,
    },
  );
  return Object.fromEntries(Object.entries(row).map(([name, value]) => [name, Number(value)])) as Used;
};

/** One after the other for each company, on this server. */
const queues = new Map<string, Promise<unknown>>();
const inTurn = <Result>(companyId: string, work: () => Promise<Result>): Promise<Result> => {
  const turn = (queues.get(companyId) ?? Promise.resolve()).then(work, work);
  const settled = turn
    .catch(() => undefined)
    .then(() => {
      if (queues.get(companyId) === settled) queues.delete(companyId);
    });
  queues.set(companyId, settled);
  return turn;
};

/** Holds the limits of a company, so that no other question is counted at the same moment, on any server. */
export const holding = <Result>(
  companyId: string,
  work: (transaction?: Transaction) => Promise<Result>,
): Promise<Result> =>
  inTurn(companyId, () =>
    sequelize.getDialect() === "postgres"
      ? sequelize.transaction(async (transaction) => {
          await AiSettings.findByPk(companyId, { transaction, lock: transaction.LOCK.UPDATE });
          return work(transaction);
        })
      : // One server alone uses this database, and there the queue is enough.
        work(),
  );

type OwnLimits = Pick<Choice, "month_tokens" | "month_cost">;

/** All limits that hold for a question: those of the company, of what it is for, and of our key. */
export const limitsFor = async (
  company: Company,
  choice: OwnLimits,
  withOurKey: boolean,
): Promise<Record<LimitKey, number | null>> => {
  const { month_tokens, month_cost, day_tokens, day_cost, person_tokens, person_cost } = await limitsOf(company.id);
  return {
    month_tokens,
    month_cost,
    day_tokens,
    day_cost,
    person_tokens,
    person_cost,
    feature_tokens: choice.month_tokens,
    feature_cost: choice.month_cost,
    our_key: withOurKey ? company.our_key_limit : null,
  };
};

/** Sets aside the most that a question can use, or refuses when that is more than a limit leaves. */
export const reserve = async (
  company: Company,
  choice: OwnLimits,
  question: Pick<AiUsage, "feature" | "model" | "with_our_key" | "input_tokens" | "output_tokens" | "cost"> & {
    user_id: string | null;
  },
): Promise<AiUsage> => {
  const limits = await limitsFor(company, choice, question.with_our_key);
  return holding(company.id, async (transaction) => {
    const used = await usedBy(company, { userId: question.user_id, feature: question.feature }, transaction);
    const tokens = question.input_tokens + question.output_tokens;
    for (const name of Object.keys(used) as LimitKey[]) {
      const limit = limits[name];
      const more = name.endsWith("tokens") ? tokens : question.cost;
      if (limit !== null && used[name] + more > limit) throw new AiError("limit", { limit: name });
    }
    return AiUsage.create(
      { ...question, company_id: company.id, status: "running", day: todayFor(company) },
      { transaction },
    );
  });
};

/** A question that is still open after this long belongs to a server that stopped. */
const LOST_AFTER = 10 * 60_000;
const KEEP_MONTHS = 13;

/** Closes what a stopped server left open, with the most it can have used. */
export const closeLostUsage = () =>
  AiUsage.update(
    { status: "failed", is_estimate: true, problem: "busy" },
    { where: { status: "running", created_at: { [Op.lt]: new Date(Date.now() - LOST_AFTER) } } },
  );

/** Forgets what is over a year old, so that a month can still be compared with the one a year before. */
export const removeOldUsage = async () => {
  const oldest = new Date();
  oldest.setUTCMonth(oldest.getUTCMonth() - KEEP_MONTHS);
  await AiUsage.destroy({ where: { day: { [Op.lt]: oldest.toISOString().slice(0, 10) } } });
};
