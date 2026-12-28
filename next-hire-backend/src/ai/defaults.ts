import { AiChoice, AiSettings, sequelize } from "../models";
import { createError } from "../utils/appError";
import { isException, isTextWork, nameOfModel, setupOf, type Defaults, type Setup } from "./choices";
import { FEATURE_KEYS, FEATURES } from "./features";
import { limitsOf } from "./limits";
import { assertUsable, goOn, remember, type Manager } from "./settings";
import type { FeatureKey } from "./types";

/*
 * One model does all the work with texts, and another one stands in for it,
 * unless a use of AI is an exception. What each use has is written down with
 * it, so what asks an AI doesn't know about defaults: an exception is simply a
 * use that has something else.
 */

export interface DefaultsEdit extends Defaults {
  /** The uses that have a model of their own. All others get the default. */
  exceptions: Partial<Record<FeatureKey, string>>;
  /** Finds matching candidates, which takes another kind of model. Null: it stays as it is. */
  search_model: string | null;
}

interface Planned extends Defaults {
  feature: FeatureKey;
}

/** What each use has from now on. */
const plan = (setup: Setup, { model, backup, exceptions, search_model }: DefaultsEdit): Planned[] => {
  const texts = FEATURE_KEYS.filter(isTextWork).map((feature): Planned => {
    const own = exceptions[feature];
    const now = setup.choices.get(feature)!;
    if (!own) return { feature, model, backup };
    // One that was an exception with this model before keeps its backup, or none.
    if (own === now.model && isException(setup, now)) return { feature, model: own, backup: now.backup ?? null };
    return { feature, model: own, backup: [backup, model].find((one) => one && one !== own) ?? null };
  });
  return search_model ? [...texts, { feature: "search_data", model: search_model, backup: null }] : texts;
};

export const saveDefaults = async (manager: Manager, given: DefaultsEdit) => {
  const { company, viewer } = manager;
  const edit = { ...given, backup: given.backup === given.model ? null : given.backup };
  if (!Object.keys(edit.exceptions).every((key) => FEATURE_KEYS.some((one) => one === key && isTextWork(one)))) {
    throw createError("Choose the exceptions from the list", 400);
  }
  const setup = await setupOf(company);
  const planned = plan(setup, edit);
  for (const { feature, model, backup } of planned) {
    const now = setup.choices.get(feature)!;
    // What it has already can stay, also when it can't be asked right now.
    if (model !== now.model) assertUsable(setup, feature, model);
    if (backup && backup !== now.backup) assertUsable(setup, feature, backup);
  }

  // Makes the settings, if there are none yet.
  await limitsOf(company.id);
  await sequelize.transaction(async (transaction) => {
    await AiSettings.update(
      { default_model: edit.model, default_backup: edit.backup },
      { where: { company_id: company.id }, transaction },
    );
    for (const { feature, model, backup } of planned) {
      const { others, ...now } = setup.choices.get(feature)!;
      const where = { company_id: company.id, feature };
      const chosen = { model, backup, others: others.filter((one) => one !== model) };
      const [row, isNew] = await AiChoice.findOrCreate({
        where,
        defaults: { ...now, ...where, ...chosen },
        transaction,
      });
      if (!isNew) await row.update(chosen, { transaction });
    }
  });

  const label = (model: string | null) => (model ? nameOfModel(setup, model) : "none");
  if (setup.defaults?.model !== edit.model || setup.defaults.backup !== edit.backup) {
    await remember(company.id, viewer, `default model ${label(edit.model)}, backup ${label(edit.backup)}`);
  }
  for (const { feature, model } of planned) {
    const isOwn = !isTextWork(feature) || !!edit.exceptions[feature];
    if (isOwn && setup.choices.get(feature)!.model !== model) {
      await remember(company.id, viewer, `${FEATURES[feature].label}: model ${label(model)}`);
    }
  }
  goOn(manager);
};
