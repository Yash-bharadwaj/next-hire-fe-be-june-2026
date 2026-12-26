import type { Viewer } from "../access/viewer";
import { AiChange, AiChoice, AiKey, AiModel, AiSettings, Company } from "../models";
import type { AiLimits } from "../models/Ai";
import { assertPassword } from "../services/accountPassword";
import { createError } from "../utils/appError";
import { runInBackground } from "../utils/background";
import { userNames } from "../utils/userNames";
import { partsOf } from "./catalogue";
import { keepUsualChoices, leaveOurKey, mayHaveBackup, problemWith, setupOf, type Setup } from "./choices";
import { FEATURES, LONGEST_ANSWER, SHORTEST_ANSWER } from "./features";
import { examineKey } from "./gateway";
import { sealKey } from "./keys";
import { limitsOf } from "./limits";
import { keepModels } from "./models";
import { AI_PROBLEMS } from "./problems";
import { PROVIDERS, PROVIDER_KEYS } from "./providers";
import { prepareDue, stopResting } from "./searchData";
import { AiError, type FeatureKey, type ProviderKey } from "./types";

/*
 * What the people who manage the AI of a company can change. They always change
 * their own company's, because it comes from the viewer and never from a request.
 */

/** Whose settings are changed, and by whom. */
export interface Manager {
  viewer: Viewer;
  company: Company;
}

export const managerFor = async (viewer: Viewer): Promise<Manager> => {
  const company = viewer.company && (await Company.findByPk(viewer.company.id));
  if (!company) throw createError("You don't belong to a company", 409);
  return { viewer, company };
};

const nameOf = async ({ userId }: Viewer) => (await userNames([userId])).get(userId) ?? "Someone";

/** Adds to the history of a company. */
export const remember = async (companyId: string, viewer: Viewer, text: string) =>
  AiChange.create({
    company_id: companyId,
    actor_id: viewer.userId,
    actor_name: await nameOf(viewer),
    text: text.slice(0, 500),
  });

/** After a change, what waited for it goes on right away. */
const goOn = ({ company }: Manager) => {
  stopResting(company.id);
  runInBackground("prepare search data", prepareDue);
};

const readKey = (provider: ProviderKey, value: unknown): string => {
  // What comes along when it is copied: a line break, or the quotes around it.
  const key = typeof value === "string" ? value.replace(/\s+/g, "").replace(/^["'`]+|["'`]+$/g, "") : "";
  const { name, keyLooksLike } = PROVIDERS[provider];
  if (!/^[\x21-\x7e]{16,400}$/.test(key)) throw createError(`This isn't a whole API key of ${name}`, 400);
  const other = PROVIDER_KEYS.find((one) => one !== provider && PROVIDERS[one].keyLooksLike.test(key));
  // It would otherwise be sent to someone who has no business with it.
  if (other && !keyLooksLike.test(key)) {
    throw createError(`This looks like a key of ${PROVIDERS[other].name}. Add it there`, 400);
  }
  return key;
};

/** Asks the provider about a key, and tells the person what is wrong with it. */
const examine = async (provider: ProviderKey, key: string) => {
  try {
    return await examineKey(provider, key);
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    const { name } = PROVIDERS[provider];
    if (error.problem === "key_refused") {
      throw createError(`${name} refused this key. Check that you copied all of it and that it is still active`, 400);
    }
    throw createError(`${name} can't check this key right now. Nothing was saved. Try again in a few minutes`, 503);
  }
};

/** Adds a key, or replaces the one before. It is tried first, so one that works is never lost to one that doesn't. */
export const saveKey = async (
  manager: Manager,
  provider: ProviderKey,
  { key: given, password, time_zone }: { key: unknown; password: unknown; time_zone?: string },
) => {
  const { viewer, company } = manager;
  await assertPassword(viewer.userId, password);
  const key = readKey(provider, given);
  const { offered, problem } = await examine(provider, key);

  const where = { company_id: company.id, provider };
  const fields = {
    secret: sealKey(company.id, provider, key),
    hint: key.slice(-4),
    problem: problem ?? null,
    problem_at: problem ? new Date() : null,
    checked_at: new Date(),
    looked_at: new Date(),
    added_by: viewer.userId,
    added_by_name: await nameOf(viewer),
  };
  const [record, isNew] = await AiKey.findOrCreate({ where, defaults: { ...where, ...fields } });
  if (!isNew) await record.update(fields);
  await keepModels(company.id, provider, offered);
  // Until someone chooses, days begin where the person is who set this up.
  if (time_zone && company.time_zone === "UTC") await company.update({ time_zone });
  const isLeavingOurs = company.may_use_our_key && !company.is_host;
  // For good: when it removes its own key one day, it doesn't come back to ours.
  if (isLeavingOurs) await company.update({ may_use_our_key: false });
  const setup = await setupOf(company);
  if (isLeavingOurs) await leaveOurKey(setup);
  await keepUsualChoices(setup);
  const what = isNew ? "added a key" : "replaced the key";
  await remember(company.id, viewer, `${what} for ${PROVIDERS[provider].name}, ending in ${fields.hint}`);
  if (isLeavingOurs) await remember(company.id, viewer, "ended the use of the AI of The Next Hire");
  goOn(manager);
};

export const removeKey = async (manager: Manager, provider: ProviderKey, password: unknown) => {
  const { viewer, company } = manager;
  await assertPassword(viewer.userId, password);
  const where = { company_id: company.id, provider };
  if ((await AiKey.destroy({ where })) === 0) throw createError("This key was already removed", 404);
  await AiModel.destroy({ where });
  await remember(company.id, viewer, `removed the key for ${PROVIDERS[provider].name}`);
};

/** Tries a key that is there, and loads what the provider offers today. */
export const refresh = async ({ company, viewer }: Manager, provider: ProviderKey) => {
  const key = (await setupOf(company)).keys.get(provider);
  if (!key) throw createError(`Add a key for ${PROVIDERS[provider].name} first`, 409);
  try {
    const { offered, problem } = await examineKey(provider, key.read());
    await keepModels(company.id, provider, offered);
    const now = new Date();
    await key.record?.update({
      problem: problem ?? null,
      problem_at: problem ? now : null,
      checked_at: now,
      looked_at: now,
    });
    goOn({ company, viewer });
    return { problem: problem ? AI_PROBLEMS[problem] : null, count: offered.length };
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    if (error.problem === "key_refused") await key.record?.update({ problem: error.problem, problem_at: new Date() });
    return { problem: AI_PROBLEMS[error.problem], count: 0 };
  }
};

/** A price that neither the app nor the provider tells. Without one, a model can't be kept within a limit. */
export const savePrice = async (
  { company, viewer }: Manager,
  { model, input, output }: { model: string; input: number; output: number },
) => {
  const { provider, name } = partsOf(model);
  const row = await AiModel.findOne({ where: { company_id: company.id, provider, name } });
  if (!row) throw createError("This model isn't in the list any more. Load the models again", 404);
  await row.update({ price: { input, output, cached: input }, price_by: await nameOf(viewer) });
  await remember(company.id, viewer, `entered the price of ${name}: $${input} in, $${output} out per million tokens`);
};

export interface ChoiceEdit {
  is_on: boolean;
  model: string;
  backup: string | null;
  longest_answer: number;
  month_tokens: number | null;
  month_cost: number | null;
  others: string[];
}

const assertUsable = (setup: Setup, feature: FeatureKey, model: string) => {
  const known = setup.models.get(model);
  const problem = problemWith(setup, model);
  if (!known || problem) throw createError(AI_PROBLEMS[problem ?? "no_model"].title, 409);
  if (known.kind !== FEATURES[feature].kind) throw createError(`${known.label} can't do this work`, 409);
};

const dollars = (amount: number | null) => (amount === null ? "none" : `$${amount}`);
const count = (tokens: number | null) => (tokens === null ? "none" : tokens.toLocaleString("en-US"));

/** What is different, in words for the history. */
const differences = (setup: Setup, before: ChoiceEdit | undefined, after: ChoiceEdit): string[] => {
  const label = (model: string | null) => (model ? (setup.models.get(model)?.label ?? partsOf(model).name) : "none");
  const parts: [string, string | undefined, string][] = [
    ["", before && (before.is_on ? "on" : "off"), after.is_on ? "on" : "off"],
    ["model", before && label(before.model), label(after.model)],
    ["backup", before && label(before.backup), label(after.backup)],
    ["longest answer", before && count(before.longest_answer), count(after.longest_answer)],
    ["tokens a month", before && count(before.month_tokens), count(after.month_tokens)],
    ["cost a month", before && dollars(before.month_cost), dollars(after.month_cost)],
    ["models for agents", before && before.others.map(label).join(", "), after.others.map(label).join(", ")],
  ];
  return parts.flatMap(([name, old, now]) => (old === now ? [] : [[name, now || "none"].filter(Boolean).join(" ")]));
};

export const saveChoice = async (manager: Manager, feature: FeatureKey, edit: ChoiceEdit) => {
  const { company, viewer } = manager;
  const setup = await setupOf(company);
  const { kind, label } = FEATURES[feature];
  assertUsable(setup, feature, edit.model);
  const backup = mayHaveBackup(feature) && edit.backup !== edit.model ? edit.backup : null;
  if (backup) assertUsable(setup, feature, backup);
  const others = feature === "agents" ? [...new Set(edit.others)].filter((one) => one !== edit.model) : [];
  others.forEach((one) => assertUsable(setup, feature, one));
  if (kind === "text" && (edit.longest_answer < SHORTEST_ANSWER || edit.longest_answer > LONGEST_ANSWER)) {
    throw createError(`An answer can have ${SHORTEST_ANSWER} to ${LONGEST_ANSWER} tokens`, 400);
  }

  const choice = { ...edit, backup, others };
  const where = { company_id: company.id, feature };
  const known = setup.choices.get(feature)!;
  const [row, isNew] = await AiChoice.findOrCreate({ where, defaults: { ...where, ...choice } });
  if (!isNew) await row.update(choice);
  const changed = differences(setup, known.model ? { ...known, model: known.model } : undefined, choice);
  if (changed.length) await remember(company.id, viewer, `${label}: ${changed.join(", ")}`);
  goOn(manager);
};

const LIMIT_NAMES: Record<keyof AiLimits, string> = {
  month_tokens: "tokens a month",
  month_cost: "cost a month",
  day_tokens: "tokens a day",
  day_cost: "cost a day",
  person_tokens: "tokens a day for each person",
  person_cost: "cost a day for each person",
};

export const saveLimits = async (
  manager: Manager,
  { time_zone, ...limits }: AiLimits & { time_zone: string },
): Promise<void> => {
  const { company, viewer } = manager;
  const before = await limitsOf(company.id);
  const names = (Object.keys(LIMIT_NAMES) as (keyof AiLimits)[]).filter((name) => before[name] !== limits[name]);
  const changed = names.map((name) => {
    const inWords = name.endsWith("cost") ? dollars : count;
    return `${LIMIT_NAMES[name]} from ${inWords(before[name])} to ${inWords(limits[name])}`;
  });
  if (company.time_zone !== time_zone) changed.push(`time zone from ${company.time_zone} to ${time_zone}`);
  if (changed.length === 0) return;
  await AiSettings.update(limits, { where: { company_id: company.id } });
  await company.update({ time_zone });
  await remember(company.id, viewer, `limits: ${changed.join(", ")}`);
  goOn(manager);
};
