import { Op } from "sequelize";
import { AiKey, Company } from "../models";
import { logger } from "../utils/logger";
import { setupOf, type Setup } from "./choices";
import { listOffered } from "./gateway";
import { noteKey } from "./keys";
import { keepModels } from "./models";
import { tellAboutKey, tellManagers } from "./notices";
import { PROVIDERS } from "./providers";
import { AiError, type ProviderKey } from "./types";

const LOOK_EVERY = 24 * 60 * 60_000;
const AT_ONCE = 5;

/** Every model that some work of a company is given to, also as a backup or for one agent. */
const modelsInUse = ({ choices }: Setup): Set<string | null> =>
  new Set(
    [...choices.values()].flatMap(({ is_on, model, backup, others }) => (is_on ? [model, backup, ...others] : [])),
  );

const loadList = async (company: Company, provider: ProviderKey) => {
  const setup = await setupOf(company);
  const key = setup.keys.get(provider);
  if (!key?.record) return;
  try {
    const offered = await listOffered(provider, key.read());
    // No provider ends all of its models at once, so an empty list is a mistake of theirs.
    if (offered.length === 0) return;
    const gone = await keepModels(company.id, provider, offered);
    await key.record.update({ checked_at: new Date() });
    const inUse = modelsInUse(setup);
    const missed = gone
      .flatMap((name) => setup.models.get(`${provider}/${name}`) ?? [])
      .filter(({ id }) => inUse.has(id));
    for (const { label } of missed) {
      await tellManagers(company, `${PROVIDERS[provider].name} no longer offers ${label}. Choose another model`);
    }
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    if (await noteKey(key, error.problem)) await tellAboutKey(company, provider, error.problem);
  }
};

/**
 * Loads once a day what each provider offers, for every company with a key of
 * its own. So new models can be chosen, and the managers hear when one that they
 * use has ended, or when a key was. Asking for the list costs nothing.
 */
export const lookForModels = async (): Promise<void> => {
  const before = { [Op.or]: [{ [Op.is]: null }, { [Op.lt]: new Date(Date.now() - LOOK_EVERY) }] };
  const due = await AiKey.findAll({ where: { looked_at: before }, order: [["looked_at", "ASC"]], limit: AT_ONCE });
  await Promise.all(
    due.map(async ({ id, company_id, provider }) => {
      // Noted first, so that no other server asks as well, and one that doesn't answer isn't asked all the time.
      const [isMine] = await AiKey.update({ looked_at: new Date() }, { where: { id, looked_at: before } });
      const company = isMine && (await Company.findByPk(company_id));
      if (company) await loadList(company, provider);
    }),
  );
  if (due.length) logger.info(`AI: looked for new models with ${due.length} keys`);
};
