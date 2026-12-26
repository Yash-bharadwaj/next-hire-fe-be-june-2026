import { decrypt, encrypt } from "../automations/secrets";
import { AiKey, type Company } from "../models";
import { logger } from "../utils/logger";
import { PROVIDERS } from "./providers";
import { AiError, type AiProblem, type ProviderKey } from "./types";

/** A key that a company can use at a provider: its own, or that of whoever runs the app. */
export interface UsableKey {
  provider: ProviderKey;
  isOurs: boolean;
  /** Only for its own. */
  record?: AiKey;
  read: () => string;
}

/**
 * The key is encrypted together with whose it is, so that a row that was copied
 * to another company or provider in the database can't be used there.
 */
export const sealKey = (companyId: string, provider: ProviderKey, key: string) =>
  encrypt(JSON.stringify([companyId, provider, key]));

/** One that can't be read any more, or belongs to someone else, has to be entered again like one that is refused. */
const openKey = ({ company_id, provider, secret }: AiKey): string => {
  try {
    const [owner, at, key] = JSON.parse(decrypt(secret)) as string[];
    if (owner === company_id && at === provider) return key;
  } catch {
    // The secret of the server was changed.
  }
  logger.error(`AI: the key of company ${company_id} for ${provider} can't be read`);
  throw new AiError("key_refused");
};

const ourKeyAt = (provider: ProviderKey) => process.env[PROVIDERS[provider].ourKey]?.trim();

/**
 * Every key that the AI of a company can use. A company with a key of its own
 * never uses ours, at no provider, and also not when its own doesn't work. Only
 * the company that runs the app has both, because ours is its own as well.
 */
export const usableKeys = async (company: Company): Promise<Map<ProviderKey, UsableKey>> => {
  const own = await AiKey.findAll({ where: { company_id: company.id } });
  const mayUseOurs = company.may_use_our_key && (company.is_host || own.length === 0);
  const keys = new Map<ProviderKey, UsableKey>();
  for (const provider of Object.keys(PROVIDERS) as ProviderKey[]) {
    const record = own.find((one) => one.provider === provider);
    if (record) keys.set(provider, { provider, isOurs: false, record, read: () => openKey(record) });
    else if (mayUseOurs && ourKeyAt(provider)) {
      keys.set(provider, { provider, isOurs: true, read: () => ourKeyAt(provider)! });
    }
  }
  return keys;
};

/** What a provider says about the key itself, and not about one question. */
const ABOUT_KEY: ReadonlySet<AiProblem> = new Set(["key_refused", "no_credit"]);
const NOTE_USE_EVERY = 60_000;

/**
 * Writes down how a key of a company did. True when it has just stopped working.
 * With our key there is nothing to write: whoever runs the app sees that in the log.
 */
export const noteKey = async ({ record }: UsableKey, problem?: AiProblem): Promise<boolean> => {
  if (!record || (problem && !ABOUT_KEY.has(problem))) return false;
  const now = new Date();
  const isSame = (record.problem ?? undefined) === problem;
  if (isSame && record.used_at && now.getTime() - record.used_at.getTime() < NOTE_USE_EVERY) return false;
  const [count] = await AiKey.update(
    { problem: problem ?? null, problem_at: problem ? now : null, used_at: now },
    // Not when the key was replaced while the question was on its way.
    { where: { id: record.id, secret: record.secret, problem: record.problem ?? null } },
  );
  return count === 1 && !!problem && !isSame;
};
