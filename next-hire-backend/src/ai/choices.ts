import { AiChoice, type Company } from "../models";
import { partsOf } from "./catalogue";
import { FEATURE_KEYS, FEATURES } from "./features";
import { usableKeys, type UsableKey } from "./keys";
import { modelsFor, usualModels, type ModelInfo } from "./models";
import type { AiProblem, FeatureKey, ProviderKey } from "./types";

/** Which model does one kind of work for a company. */
export type Choice = Pick<
  AiChoice,
  "feature" | "is_on" | "backup" | "longest_answer" | "month_tokens" | "month_cost" | "others"
> & {
  /** Null while no key of the company can do this work. */
  model: string | null;
};

/** All that decides how the AI of a company works. */
export interface Setup {
  company: Company;
  keys: Map<ProviderKey, UsableKey>;
  models: Map<string, ModelInfo>;
  choices: Map<FeatureKey, Choice>;
}

/** The numbers of two models can't be compared, so nothing can stand in for the one that searches. */
export const mayHaveBackup = (feature: FeatureKey) => FEATURES[feature].kind !== "search";

const usualChoice = (feature: FeatureKey, models: Map<string, ModelInfo>, providers: ProviderKey[]): Choice => {
  const usual = usualModels(FEATURES[feature].kind, models, providers);
  return {
    feature,
    is_on: true,
    model: usual?.model ?? null,
    backup: (mayHaveBackup(feature) && usual?.backup) || null,
    longest_answer: FEATURES[feature].longest,
    month_tokens: null,
    month_cost: null,
    others: [],
  };
};

export const setupOf = async (company: Company): Promise<Setup> => {
  const [keys, rows] = await Promise.all([
    usableKeys(company),
    AiChoice.findAll({ where: { company_id: company.id } }),
  ]);
  const models = await modelsFor(company.id, keys);
  const choices = new Map(
    FEATURE_KEYS.map((feature): [FeatureKey, Choice] => {
      const row = rows.find((one) => one.feature === feature);
      // As plain data: what is read here must stay the same while the row is changed.
      const known = row && (row.get({ plain: true }) as Choice);
      return [feature, known ?? usualChoice(feature, models, [...keys.keys()])];
    }),
  );
  return { company, keys, models, choices };
};

/**
 * Writes down the usual choice for everything that has none yet. From then on a
 * new key, or one that is removed, never moves work to another provider by itself.
 */
export const keepUsualChoices = async (setup: Setup) => {
  const known = await AiChoice.findAll({ where: { company_id: setup.company.id }, attributes: ["feature"] });
  const missing = [...setup.choices.values()].filter(({ feature }) => !known.some((one) => one.feature === feature));
  await AiChoice.bulkCreate(
    missing.flatMap((choice) =>
      choice.model ? [{ ...choice, model: choice.model, company_id: setup.company.id }] : [],
    ),
    { ignoreDuplicates: true },
  );
};

/**
 * For a company that used our key until it added one of its own: what ours did
 * goes to a model of theirs. Limits, and what was turned off, stay as they are.
 */
export const leaveOurKey = async ({ company, keys, models }: Setup) => {
  const rows = await AiChoice.findAll({ where: { company_id: company.id } });
  for (const row of rows.filter(({ model }) => !keys.has(partsOf(model).provider))) {
    const { model, backup } = usualChoice(row.feature, models, [...keys.keys()]);
    if (model) await row.update({ model, backup, others: [] });
    else await row.destroy();
  }
};

/** Why this model can't be asked, or nothing when it can. */
export const problemWith = ({ keys, models }: Setup, model: string | null): AiProblem | undefined => {
  if (keys.size === 0) return "off";
  if (!model || !keys.has(partsOf(model).provider)) return "no_key";
  const known = models.get(model);
  if (!known) return "no_model";
  return known.price ? undefined : "no_price";
};

/** The models for a piece of work, in the order in which they are asked, or why there is none. */
export const modelsToAsk = (setup: Setup, feature: FeatureKey, wanted?: string | null): string[] | AiProblem => {
  const { is_on, model, backup, others } = setup.choices.get(feature)!;
  if (setup.keys.size === 0) return "off";
  if (!is_on) return "feature_off";
  // What someone chose for one agent counts for as long as it is allowed.
  const first = wanted && others.includes(wanted) ? wanted : model;
  const problem = problemWith(setup, first);
  const list = [first, backup].filter((one): one is string => !!one && !problemWith(setup, one));
  return list.length ? [...new Set(list)] : (problem ?? "no_key");
};

/** The models that an agent can use: that of the company first. None when agents can't work at all. */
export const modelsForAgents = async (company: Company | null): Promise<Pick<ModelInfo, "id" | "label">[]> => {
  if (!company) return [];
  const setup = await setupOf(company);
  const models = modelsToAsk(setup, "agents");
  if (!Array.isArray(models)) return [];
  const allowed = setup.choices.get("agents")!.others.filter((id) => !problemWith(setup, id));
  return [...new Set([models[0], ...allowed])].map((id) => ({ id, label: setup.models.get(id)!.label }));
};

/** Whether the AI can do this kind of work for a company right now, as far as its settings go. */
export const isReady = async (company: Company | null, feature: FeatureKey): Promise<boolean> =>
  !!company && Array.isArray(modelsToAsk(await setupOf(company), feature));
