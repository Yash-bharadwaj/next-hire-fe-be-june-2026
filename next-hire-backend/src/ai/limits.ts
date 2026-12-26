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

/** What a company used until now, for each limit. What is still running counts with the most that it can use. */
export const usedBy = async (
  company: Company,
  { userId = null, feature = null }: { userId?: string | null; feature?: FeatureKey | null } = {},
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
     FROM ai_usage WHERE company_id = :companyId AND day >= :month`,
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
const holding = <Result>(companyId: string, work: (transaction?: Transaction) => Promise<Result>): Promise<Result> =>
  inTurn(companyId, () =>
    sequelize.getDialect() === "postgres"
      ? sequelize.transaction(async (transaction) => {
          await AiSettings.findByPk(companyId, { transaction, lock: transaction.LOCK.UPDATE });
          return work(transaction);
        })
      : // One server alone uses this database, and there the queue is enough.
        work(),
  );

export interface Reservation {
  usage: AiUsage;
  /** How full the month is once this is through, from 0 to 1. Null without a limit. */
  fullness: number | null;
}

/** Sets aside the most that a question can use, or refuses when that is more than a limit leaves. */
export const reserve = async (
  company: Company,
  choice: Pick<Choice, "month_tokens" | "month_cost">,
  question: Pick<AiUsage, "feature" | "model" | "with_our_key" | "input_tokens" | "output_tokens" | "cost"> & {
    user_id: string | null;
  },
): Promise<Reservation> => {
  const settings = await limitsOf(company.id);
  return holding(company.id, async (transaction) => {
    const used = await usedBy(company, { userId: question.user_id, feature: question.feature }, transaction);
    const limits: Record<LimitKey, number | null | undefined> = {
      ...(settings.get() as AiLimits),
      feature_tokens: choice.month_tokens,
      feature_cost: choice.month_cost,
      our_key: question.with_our_key ? company.our_key_limit : null,
    };
    const tokens = question.input_tokens + question.output_tokens;
    for (const name of Object.keys(used) as LimitKey[]) {
      const limit = limits[name] ?? null;
      const more = name.endsWith("tokens") ? tokens : question.cost;
      if (limit !== null && used[name] + more > limit) throw new AiError("limit", { limit: name });
    }
    const usage = await AiUsage.create(
      { ...question, company_id: company.id, status: "running", day: todayFor(company) },
      { transaction },
    );
    const shares = (["month_tokens", "month_cost"] as const).flatMap((name) =>
      settings[name] ? [used[name] / settings[name]] : [],
    );
    return { usage, fullness: shares.length ? Math.max(...shares) : null };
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

/** Remembers that the managers were told. False: they were already, by this or another server. */
export const markTold = async (companyId: string, mark: string): Promise<boolean> => {
  const [count] = await AiSettings.update(
    { told: mark },
    { where: { company_id: companyId, [Op.or]: [{ told: null }, { told: { [Op.ne]: mark } }] } },
  );
  return count === 1;
};
