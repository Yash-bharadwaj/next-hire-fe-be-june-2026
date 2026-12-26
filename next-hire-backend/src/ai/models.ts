import { AiModel } from "../models";
import { isVersionOf, knownModel, knownPrice, MODELS, partsOf } from "./catalogue";
import type { UsableKey } from "./keys";
import { PROVIDERS } from "./providers";
import type { ModelKind, OfferedModel, Price, ProviderKey } from "./types";

/** A model with all that decides whether a company can use it. */
export interface ModelInfo {
  /** "google/gemini-3.5-flash-lite" */
  id: string;
  provider: ProviderKey;
  label: string;
  kind: ModelKind;
  about: string | null;
  /** Null: nobody knows what it costs, so it can't be kept within a limit and isn't used. */
  price: Price | null;
  price_by: string | null;
  /** Whether the app knows it, and doesn't only have its name from a list. */
  is_known: boolean;
}

/** The models from the app's own list, for a key whose provider was never asked for one. */
const fromCatalogue = (provider: ProviderKey): ModelInfo[] =>
  Object.keys(MODELS)
    .filter((id) => partsOf(id).provider === provider)
    .map((id) => describe(provider, { name: partsOf(id).name, kind: MODELS[id].kind }));

const describe = (
  provider: ProviderKey,
  { name, kind, label, price, price_by }: OfferedModel & { price_by?: string | null },
): ModelInfo => {
  const id = `${provider}/${name}`;
  const known = knownModel(id);
  // A dated version of a model that we know keeps its date, or there would be two with the same name.
  const isPlain = !!known && !/\d{4}/.test(name);
  return {
    id,
    provider,
    label: (isPlain && known.label) || label || name,
    kind: known?.kind ?? kind,
    about: known?.about ?? null,
    price: price ?? knownPrice(id) ?? null,
    price_by: price_by ?? null,
    is_known: !!known,
  };
};

/** Every model that the keys of a company can use, by its id. */
export const modelsFor = async (
  companyId: string,
  keys: ReadonlyMap<ProviderKey, UsableKey>,
): Promise<Map<string, ModelInfo>> => {
  const rows = await AiModel.findAll({ where: { company_id: companyId }, order: [["name", "ASC"]] });
  const models = [...keys.keys()].flatMap((provider) => {
    const own = rows.filter((row) => row.provider === provider);
    if (own.length === 0) return fromCatalogue(provider);
    return own
      .filter(({ is_offered }) => is_offered)
      .map(({ name, kind, label, price, price_by }) =>
        describe(provider, { name, kind, label: label ?? undefined, price: price ?? undefined, price_by }),
      );
  });
  return new Map(models.map((model) => [model.id, model]));
};

/** The model that a key starts with for this kind of work, and another one in case it can't answer. */
export const usualModels = (kind: ModelKind, models: ReadonlyMap<string, ModelInfo>, providers: ProviderKey[]) => {
  for (const provider of providers) {
    const wanted = PROVIDERS[provider].usual[kind].map((name) => `${provider}/${name}`);
    const [model, backup] = wanted.filter((id) => models.get(id)?.price);
    if (model) return { model, backup: backup ?? null };
  }
  return null;
};

/** Keeps the newest list of a provider. Prices that a person entered stay. */
export const keepModels = async (companyId: string, provider: ProviderKey, offered: OfferedModel[]) => {
  const where = { company_id: companyId, provider };
  const known = new Map((await AiModel.findAll({ where })).map((row) => [row.name, row]));
  // The same name twice would be refused by the database, and with it the whole list.
  const newest = new Map(offered.map((one) => [one.name, one]));
  for (const [name, { kind, label, price }] of newest) {
    const row = known.get(name);
    const found = { kind, label: label ?? null, is_offered: true };
    if (!row) await AiModel.create({ ...where, name, ...found, price: price ?? null });
    else await row.update({ ...found, ...(!row.price_by && { price: price ?? null }) });
  }
  const gone = [...known.values()].filter(({ name, is_offered }) => is_offered && !newest.has(name));
  await AiModel.update({ is_offered: false }, { where: { id: gone.map(({ id }) => id) } });
};

/** Whether the model that answered is the one that was asked. */
export const isSameModel = (answered: string, asked: string) =>
  isVersionOf(answered, asked) || isVersionOf(asked, answered);
