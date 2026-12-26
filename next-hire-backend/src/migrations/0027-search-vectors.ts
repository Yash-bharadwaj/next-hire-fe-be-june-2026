import { CandidateVector, JobVector, sequelize } from "../models";
import type { Migration } from ".";

/** The model that made every vector until now. */
const FIRST_MODEL = "google/gemini-embedding-001";

/**
 * Vectors in tables of their own, one for each model that a company searches
 * with. The old columns stay, for the server that still runs during the update.
 */
export const searchVectors: Migration = {
  id: "0027-search-vectors",
  up: async () => {
    await CandidateVector.sync();
    await JobVector.sync();
    const isPostgres = sequelize.getDialect() === "postgres";
    for (const [from, to] of [
      ["candidates", "candidate_vectors"],
      ["jobs", "job_vectors"],
    ]) {
      await sequelize.query(
        `INSERT INTO ${to} (record_id, model, embedding, checked_at)
         SELECT id, :model, ${isPostgres ? "embedding::json" : "embedding"}, :now FROM ${from}
         WHERE embedding IS NOT NULL AND embedding <> ''
         ON CONFLICT DO NOTHING`,
        { replacements: { model: FIRST_MODEL, now: new Date() } },
      );
    }
  },
};
