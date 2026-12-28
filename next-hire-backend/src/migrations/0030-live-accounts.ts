import { currentDatabase, hasDemo, inDatabase } from "../config/database";
import { User } from "../models";
import { copyAccount } from "../services/accounts/copyAccount";
import { settleCompanies } from "../services/companyRecords";
import { USE_FIELDS, usesAccount } from "../services/accounts/usesAccount";
import { hasMailbox } from "../utils/email";
import { logger } from "../utils/logger";
import type { Migration } from ".";

/**
 * There used to be one database, which is now the demo data. Real people who
 * have signed in keep their login in the live one, which starts without any of
 * the records. The candidates that recruiters added are such records: they have
 * an account as well, but nobody has used it.
 */
export const liveAccounts: Migration = {
  id: "0030-live-accounts",
  up: async () => {
    if (!hasDemo || currentDatabase() !== "live") return;
    // Whoever comes along gets a role of their company, so its roles have to be there.
    await settleCompanies();
    const known = new Set((await User.findAll({ attributes: ["id"] })).map(({ id }) => id));
    await inDatabase("demo", async () => {
      const accounts = await User.findAll({
        where: { status: "active", email_verified: true },
        attributes: ["id", "email", ...USE_FIELDS],
        order: [["created_at", "ASC"]],
      });
      // An earlier start can have stopped in the middle.
      const real = accounts.filter((user) => usesAccount(user) && hasMailbox(user.email!) && !known.has(user.id));
      for (const { id } of real) await copyAccount(id, "live");
      logger.info(`Live accounts: ${real.length} of ${accounts.length} came from the first database`);
    });
  },
};
