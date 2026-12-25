import { AutomationConnection, IncomingAddress } from "../models";
import { logger } from "../utils/logger";
import { encrypt, readOldSecret } from "./secrets";

/**
 * Once SECRETS_KEY is set, what was stored before it is still encrypted with
 * the key of the sign-ins. This encrypts it again, so that the key of the
 * sign-ins can be changed without breaking every connection.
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
    const auth_header_value = connection.auth_header_value ? renew(connection.auth_header_value) : undefined;
    if (signing_secret || auth_header_value) {
      await connection.update({
        ...(signing_secret && { signing_secret }),
        ...(auth_header_value && { auth_header_value }),
      });
    }
  }
  for (const address of await IncomingAddress.findAll()) {
    const key = renew(address.key);
    if (key) await address.update({ key });
  }
  if (count) logger.info(`Encrypted ${count} stored secrets with SECRETS_KEY`);
};
