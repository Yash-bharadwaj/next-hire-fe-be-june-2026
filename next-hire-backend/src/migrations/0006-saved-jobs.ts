import { SavedJob } from "../models";
import type { Migration } from ".";

/** The jobs candidates mark with a heart. They used to be forgotten on reload. */
export const savedJobs: Migration = {
  id: "0006-saved-jobs",
  // Creates the table with its indexes, and does nothing when it exists.
  up: async () => {
    await SavedJob.sync();
  },
};
