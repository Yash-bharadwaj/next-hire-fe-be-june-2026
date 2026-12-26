import type { JobOneTimeCost } from "../models/JobProfitability";
import { createError } from "../utils/appError";

const MOST_COSTS = 100;

const amountOf = (value: unknown): number => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > Number.MAX_SAFE_INTEGER) {
    throw createError("Every amount has to be a number from 0 up", 400);
  }
  return amount;
};

const isGiven = (value: unknown) => value !== undefined && value !== null && value !== "";

/** Takes over the amounts that this part of the breakdown knows. What isn't given stays as it is. */
export const takeAmounts = <Part extends object>(known: Part, given: unknown): Part =>
  Object.fromEntries(
    Object.entries(known).map(([name, value]) => {
      const next = (given as Record<string, unknown> | null | undefined)?.[name];
      if (typeof value === "object") return [name, takeAmounts(value, next)];
      return [name, isGiven(next) ? amountOf(next) : value];
    }),
  ) as Part;

/** The list of costs that come once, as it should be from now on. */
export const takeCosts = (given: unknown): JobOneTimeCost[] => {
  if (!Array.isArray(given) || given.length > MOST_COSTS) {
    throw createError(`One-time costs are a list of up to ${MOST_COSTS}`, 400);
  }
  return given.map((cost) => ({
    label: String(cost?.label ?? "")
      .trim()
      .slice(0, 200),
    amount: isGiven(cost?.amount) ? amountOf(cost.amount) : 0,
  }));
};
