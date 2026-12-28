import { Resolver } from "node:dns/promises";
import { logger } from "./logger";

/** "off", or the address of another name server, such as that of the tests. Usually the server's own. */
const { MAIL_DNS } = process.env;
const resolver = new Resolver({ timeout: 2000, tries: 2 });
if (MAIL_DNS && MAIL_DNS !== "off") resolver.setServers([MAIL_DNS]);

/** What a name server answers when there is no such domain, or nothing of the kind that was asked for. */
const isNothing = (error: unknown) => ["ENOTFOUND", "ENODATA"].includes((error as { code?: string }).code ?? "");

const has = (records: Promise<unknown[]>) =>
  records.then(
    (found) => found.length > 0,
    (error) => {
      if (isNothing(error)) return false;
      throw error;
    },
  );

/**
 * Whether the domain of an address takes emails. Whether somebody has exactly
 * this address there, only its mail server knows, and that is known once an
 * email was sent. When the name servers don't answer, the address counts as good.
 */
export const takesEmails = async (address: string): Promise<boolean> => {
  if (MAIL_DNS === "off") return true;
  const domain = address.slice(address.lastIndexOf("@") + 1);
  try {
    const servers = await resolver.resolveMx(domain).catch((error) => {
      if (isNothing(error)) return [];
      throw error;
    });
    // One without a name says that no email is wanted (RFC 7505).
    if (servers.length > 0) return servers.some(({ exchange }) => !!exchange && exchange !== ".");
    // Without any, emails go to the domain itself (RFC 5321, 5.1).
    return (await has(resolver.resolve4(domain))) || (await has(resolver.resolve6(domain)));
  } catch (error) {
    logger.warn(`Could not look up the mail server of ${domain}: ${(error as Error).message}`);
    return true;
  }
};
