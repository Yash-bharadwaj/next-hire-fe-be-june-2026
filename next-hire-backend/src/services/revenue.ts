import type { Placement } from "../models";

/** Placements that happened. An offer that isn't accepted yet is on hold, and one that ended early is no success. */
export const HIRED_PLACEMENTS = ["active", "completed"];

/** Money is never added up across currencies, so every sum has one amount for each. */
export type Amounts = Record<string, number>;

export const addAmount = (amounts: Amounts, currency: string, amount: number) => {
  amounts[currency] = (amounts[currency] ?? 0) + amount;
};

/** What placements brought in: their commission. The salary belongs to the candidate. */
export const revenueOf = (placements: Pick<Placement, "commission_amount" | "salary_currency">[]): Amounts => {
  const revenue: Amounts = {};
  for (const { commission_amount, salary_currency } of placements) {
    const amount = Number(commission_amount) || 0;
    if (amount) addAmount(revenue, salary_currency, amount);
  }
  return revenue;
};

/** For a card with room for one number. Without a currency when there are several, as nothing sums them up. */
export const asOneAmount = (amounts: Amounts, usualCurrency = "USD"): { amount: number; currency: string | null } => {
  const [first, ...others] = Object.entries(amounts);
  if (others.length) return { amount: 0, currency: null };
  return first ? { amount: first[1], currency: first[0] } : { amount: 0, currency: usualCurrency };
};
