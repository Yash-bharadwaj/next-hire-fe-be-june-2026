import { literal, Op } from "sequelize";
import { AiChange, AiUsage, type Company } from "../models";
import type { AiLimits } from "../models/Ai";
import { todayFor } from "../services/companies";
import { userNames } from "../utils/userNames";
import { mostItCosts, partsOf } from "./catalogue";
import { isException, mayHaveBackup, modelsToAsk, nameOfModel, problemWith, setupOf, type Setup } from "./choices";
import { FEATURE_KEYS, FEATURES, LONGEST_ANSWER, SHORTEST_ANSWER } from "./features";
import { limitsOf, usedBy } from "./limits";
import { reachedLimits } from "./limitWatch";
import { usualModels, type ModelInfo } from "./models";
import { AI_PROBLEMS } from "./problems";
import { PROVIDER_KEYS, PROVIDERS } from "./providers";
import { progressOf } from "./searchData";
import type { AiProblem, FeatureKey } from "./types";

/*
 * What the AI Models page shows. Everyone in a company sees which AI does what
 * and what they used themselves. Whoever manages it also sees the state of the
 * keys, prices, limits and what everyone used. Nobody ever gets a key back.
 */

const inWords = (problem: AiProblem | null | undefined) => {
  if (!problem) return null;
  const { title, advice } = AI_PROBLEMS[problem];
  return { code: problem, title, advice };
};

/** What a thousand pieces of this work cost with a model, on average. */
const costOfThousand = (feature: FeatureKey, { price }: ModelInfo): number | null => {
  const { input, output } = FEATURES[feature].typical;
  return price && mostItCosts({ ...price, written: undefined }, input * 1000, output * 1000);
};

/** What everyone may see: which models do the work, and whether they can. */
const describeFeatures = (setup: Setup) =>
  FEATURE_KEYS.map((key) => {
    const { label, description, kind } = FEATURES[key];
    const { is_on, model } = setup.choices.get(key)!;
    const asked = modelsToAsk(setup, key);
    return {
      key,
      label,
      description,
      kind,
      is_on,
      model: model && { id: model, label: nameOfModel(setup, model), provider: partsOf(model).provider },
      problem: is_on && !Array.isArray(asked) ? inWords(problemWith(setup, model) ?? asked) : null,
    };
  });

const forEveryone = async (company: Company, setup: Setup, userId: string) => {
  const [used, limits] = await Promise.all([usedBy(company, { userId }), limitsOf(company.id)]);
  return {
    company: { name: company.name, is_host: company.is_host },
    providers: PROVIDER_KEYS.filter((key) => setup.keys.has(key)).map((key) => ({
      key,
      name: PROVIDERS[key].name,
      is_working: !setup.keys.get(key)!.record?.problem,
    })),
    features: describeFeatures(setup),
    mine: {
      tokens: used.person_tokens,
      cost: used.person_cost,
      tokens_limit: limits.person_tokens,
      cost_limit: limits.person_cost,
    },
  };
};

const describeProviders = ({ keys, models }: Setup) =>
  PROVIDER_KEYS.map((key) => {
    const { name, keyPage, pricePage, embed } = PROVIDERS[key];
    const { record, isOurs } = keys.get(key) ?? {};
    return {
      key,
      name,
      key_page: keyPage,
      price_page: pricePage,
      /** Whether it can also find matching candidates. */
      can_search: !!embed,
      source: record ? "own" : isOurs ? "ours" : null,
      hint: record?.hint ?? null,
      problem: inWords(record?.problem),
      problem_at: record?.problem_at ?? null,
      checked_at: record?.checked_at ?? null,
      used_at: record?.used_at ?? null,
      added_by: record?.added_by_name ?? null,
      added_at: record?.created_at ?? null,
      models: [...models.values()].filter(({ provider }) => provider === key).length,
    };
  });

const forManagers = async (company: Company, setup: Setup) => {
  const settings = await limitsOf(company.id);
  const { month_tokens, month_cost, day_tokens, day_cost, person_tokens, person_cost } = settings;
  const limits: AiLimits = { month_tokens, month_cost, day_tokens, day_cost, person_tokens, person_cost };
  const isReached = reachedLimits(company, settings);
  const searching = modelsToAsk(setup, "search_data");
  const [used, perFeature, progress] = await Promise.all([
    usedBy(company),
    usageBy(company, "feature"),
    Array.isArray(searching) ? progressOf(searching[0]) : null,
  ]);
  const choices = FEATURE_KEYS.map((key) => {
    const { backup, longest_answer, month_tokens, month_cost, others } = setup.choices.get(key)!;
    const { tokens = 0, cost = 0 } = perFeature.find((one) => one.key === key) ?? {};
    return {
      key,
      backup: backup && { id: backup, label: nameOfModel(setup, backup) },
      may_have_backup: mayHaveBackup(key),
      /** Whether it has another model or backup than the default. */
      is_exception: isException(setup, setup.choices.get(key)!),
      longest_answer,
      month_tokens,
      month_cost,
      is_reached: isReached("feature_tokens", month_tokens, key) || isReached("feature_cost", month_cost, key),
      others,
      used: { tokens, cost },
      unit: FEATURES[key].typical.unit,
      /** For each model that can do it: what a thousand pieces of this work cost. */
      costs: Object.fromEntries(
        [...setup.models.values()]
          .filter(({ kind }) => kind === FEATURES[key].kind)
          .map((model) => [model.id, costOfThousand(key, model)]),
      ),
    };
  });
  const providers = [...setup.keys.keys()];
  const ourLimit = company.may_use_our_key ? company.our_key_limit : null;
  return {
    providers: describeProviders(setup),
    models: [...setup.models.values()],
    choices,
    defaults: setup.defaults,
    /** What the app would choose with the keys that there are. */
    suggested: {
      ...(usualModels("text", setup.models, providers) ?? { model: null, backup: null }),
      search_model: usualModels("search", setup.models, providers)?.model ?? null,
    },
    limits,
    /** Those that have stopped someone. */
    reached: (Object.keys(limits) as (keyof AiLimits)[]).filter((name) => isReached(name, limits[name])),
    time_zone: company.time_zone,
    used,
    our_key_limit: ourLimit,
    is_our_key_used_up: isReached("our_key", ourLimit),
    longest_answer: { least: SHORTEST_ANSWER, most: LONGEST_ANSWER },
    /** Whoever has an empty profile isn't waited for. */
    search_data: progress && { ready: progress.ready, total: progress.total - progress.empty },
  };
};

export const describeAi = async (company: Company, userId: string, mayManage: boolean) => {
  const setup = await setupOf(company);
  const [shared, manage] = await Promise.all([
    forEveryone(company, setup, userId),
    mayManage ? forManagers(company, setup) : null,
  ]);
  return { ...shared, manage };
};

type Group = "feature" | "model" | "user_id" | "day";

interface Sum {
  key: string | null;
  questions: number;
  failed: number;
  tokens: number;
  cost: number;
}

/** What a company used in a month, "2026-12", added up by one thing. */
const usageBy = async (company: Company, group: Group, month = todayFor(company).slice(0, 7)): Promise<Sum[]> => {
  const rows = (await AiUsage.findAll({
    where: { company_id: company.id, day: { [Op.gte]: `${month}-01`, [Op.lte]: `${month}-31` } },
    attributes: [
      [group, "key"],
      [literal("COUNT(*)"), "questions"],
      [literal("SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END)"), "failed"],
      [literal("SUM(input_tokens + output_tokens)"), "tokens"],
      [literal("SUM(cost)"), "cost"],
    ],
    group: [group],
    raw: true,
  })) as unknown as Record<keyof Sum, string | number | null>[];
  return rows.map(({ key, questions, failed, tokens, cost }) => ({
    key: key === null ? null : String(key),
    questions: Number(questions),
    failed: Number(failed),
    tokens: Number(tokens),
    cost: Number(cost),
  }));
};

const byCost = (one: Sum, other: Sum) => other.cost - one.cost || other.tokens - one.tokens;
const named = (sums: Sum[], nameOf: (key: string | null) => string) =>
  sums.sort(byCost).map((sum) => ({ ...sum, name: nameOf(sum.key) }));

/** One month in numbers, for whoever manages the AI of a company. */
export const reportUsage = async (company: Company, wanted?: string) => {
  const month = wanted ?? todayFor(company).slice(0, 7);
  const setup = await setupOf(company);
  const [features, models, people, days] = await Promise.all([
    usageBy(company, "feature", month),
    usageBy(company, "model", month),
    usageBy(company, "user_id", month),
    usageBy(company, "day", month),
  ]);
  const names = await userNames(people.flatMap(({ key }) => key ?? []));
  const total = (what: "questions" | "failed" | "tokens" | "cost") => features.reduce((sum, one) => sum + one[what], 0);
  return {
    month,
    total: { questions: total("questions"), failed: total("failed"), tokens: total("tokens"), cost: total("cost") },
    features: named(features, (key) => FEATURES[key as FeatureKey]?.label ?? key ?? ""),
    models: named(models, (key) => nameOfModel(setup, key ?? "")),
    people: named(people, (key) => (key ? (names.get(key) ?? "Someone who left") : "The app itself")),
    days: days.sort((one, other) => (one.key ?? "").localeCompare(other.key ?? "")),
  };
};

const CHANGES_SHOWN = 100;

export const listChanges = async (company: Company) =>
  AiChange.findAll({
    where: { company_id: company.id },
    attributes: ["id", "actor_name", "text", "created_at"],
    order: [["created_at", "DESC"]],
    limit: CHANGES_SHOWN,
  });
