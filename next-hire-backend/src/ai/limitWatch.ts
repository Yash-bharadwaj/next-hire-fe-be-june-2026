import { AiSettings, type Company } from "../models";
import { todayFor } from "../services/companies";
import type { Choice } from "./choices";
import { FEATURES } from "./features";
import { holding, limitsFor, usedBy } from "./limits";
import { tellManagers } from "./notices";
import type { FeatureKey, LimitKey } from "./types";

/** The limits that stop everyone. What one person has used up today is for that person alone. */
const WATCHED = [
  "month_cost",
  "month_tokens",
  "day_cost",
  "day_tokens",
  "feature_cost",
  "feature_tokens",
  "our_key",
] as const satisfies LimitKey[];
type Watched = (typeof WATCHED)[number];

/** From here on a limit is close. */
const CLOSE = 0.8;

const isForDay = (limit: Watched) => limit.startsWith("day");
const isForFeature = (limit: Watched) => limit.startsWith("feature");

/** The same limit with another amount is a new one, which its managers hear about again. */
const markOf = (limit: Watched, most: number, feature: FeatureKey | null) =>
  [isForFeature(limit) && feature, limit, most].filter((part) => part !== false).join(" ");

const periodOf = (limit: Watched, company: Company) => todayFor(company).slice(0, isForDay(limit) ? 10 : 7);

const textFor = (limit: Watched, state: "close" | "reached", feature: FeatureKey) => {
  const isClose = state === "close";
  if (limit === "our_key")
    return `Your company has used ${isClose ? "80% of" : "all"} the AI that The Next Hire gives it this month`;
  const whose = isForFeature(limit) ? `"${FEATURES[feature].label}"` : "Your company";
  const which = `AI ${limit.endsWith("tokens") ? "token" : "cost"} limit for ${isForDay(limit) ? "today" : "this month"}`;
  return isClose ? `${whose} has used 80% of its ${which}` : `${whose} has reached its ${which}`;
};

/** Writes down how full a limit is. False: it was already known, by this or another server. */
const noteFullness = (company: Company, mark: string, period: string, state: "close" | "reached"): Promise<boolean> =>
  holding(company.id, async (transaction) => {
    const settings = await AiSettings.findByPk(company.id, { transaction, rejectOnEmpty: true });
    const month = period.slice(0, 7);
    const known = settings.fullness ?? {};
    const before = known[mark];
    if (before?.period === period && (before.state === state || before.state === "reached")) return false;
    const current = Object.entries(known).filter(([, { period: when }]) => when.startsWith(month));
    await settings.update({ fullness: { ...Object.fromEntries(current), [mark]: { period, state } } }, { transaction });
    return true;
  });

/**
 * Looks at the limits after a question, or after one that was refused because it
 * `wanted` more than was left. The managers hear once when a limit for a month is
 * close, and once when it is reached. Only what was really used counts here, not
 * what other questions set aside for a moment.
 */
export const watchLimits = async (
  { company, choice, withOurKey }: { company: Company; choice: Choice; withOurKey: boolean },
  wanted = { tokens: 0, cost: 0 },
): Promise<void> => {
  const { feature } = choice;
  const limits = await limitsFor(company, choice, withOurKey);
  const used = await usedBy(company, { feature, isDone: true });
  for (const limit of WATCHED) {
    const most = limits[limit];
    if (most === null) continue;
    const next = used[limit] + (limit.endsWith("tokens") ? wanted.tokens : wanted.cost);
    const isReached = used[limit] >= most || next > most;
    if (!isReached && (isForDay(limit) || used[limit] < most * CLOSE)) continue;
    const state = isReached ? "reached" : "close";
    const isNews = await noteFullness(company, markOf(limit, most, feature), periodOf(limit, company), state);
    if (isNews) await tellManagers(company, textFor(limit, state, feature));
  }
};

/** Tells for each limit of a company whether it has stopped someone, in the month or on the day it is for. */
export const reachedLimits =
  (company: Company, { fullness }: AiSettings) =>
  (limit: LimitKey, most: number | null, feature: FeatureKey | null = null): boolean => {
    const watched = WATCHED.find((name) => name === limit);
    if (!watched || most === null) return false;
    const known = fullness?.[markOf(watched, most, feature)];
    return known?.state === "reached" && known.period === periodOf(watched, company);
  };
