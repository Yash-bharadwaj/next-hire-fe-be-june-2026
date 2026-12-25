import { SentEmail } from "../models";
import type { Migration } from ".";

/** The emails that went to candidates, for the Email Center. */
export const sentEmails: Migration = {
  id: "0019-sent-emails",
  // Creates the table with its indexes, and does nothing when it exists.
  up: async () => {
    await SentEmail.sync();
  },
};
