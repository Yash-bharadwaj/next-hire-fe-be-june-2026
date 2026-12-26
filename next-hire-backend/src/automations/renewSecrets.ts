import { AiKey, AutomationConnection, CalendarAccount, CalendarLink, IncomingAddress } from "../models";
import { logger } from "../utils/logger";
import { encrypt, isOldAddress, openAddress, readOldSecret } from "./secrets";

/**
 * Once SECRETS_KEY is set, what was stored before it is still encrypted with
 * the key of the sign-ins. This encrypts it again, so that the key of the
 * sign-ins can be changed without breaking every connection. Addresses from
 * before they were stored like keys are encrypted too.
 */
export const renewSecrets = async () => {
  let count = 0;
  const renew = (stored: string) => {
    const text = readOldSecret(stored);
    if (text === undefined) return undefined;
    count += 1;
    return encrypt(text);
  };
  for (const connection of await AutomationConnection.findAll()) {
    const signing_secret = renew(connection.signing_secret);
    const secret = connection.secret ? renew(connection.secret) : undefined;
    const stored = connection.getDataValue("url");
    const url = isOldAddress(stored) ? openAddress(stored) : undefined;
    if (url) count += 1;
    if (signing_secret || secret || url) {
      await connection.update({
        ...(url && { url }),
        ...(signing_secret && { signing_secret }),
        ...(secret && { secret }),
      });
    }
  }
  for (const address of await IncomingAddress.findAll()) {
    const key = renew(address.key);
    if (key) await address.update({ key });
  }
  for (const link of await CalendarLink.findAll()) {
    const key = renew(link.key);
    if (key) await link.update({ key });
  }
  for (const account of await CalendarAccount.findAll()) {
    const refresh_token = account.refresh_token ? renew(account.refresh_token) : undefined;
    if (refresh_token) await account.update({ refresh_token });
  }
  for (const aiKey of await AiKey.findAll()) {
    const secret = renew(aiKey.secret);
    if (secret) await aiKey.update({ secret });
  }
  if (count) logger.info(`Encrypted ${count} stored secrets again`);
};
