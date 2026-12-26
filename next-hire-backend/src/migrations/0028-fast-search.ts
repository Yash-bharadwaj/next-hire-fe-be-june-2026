import { MODELS } from "../ai/catalogue";
import { SEARCH_SIZE } from "../ai/providers/searchSize";
import { sequelize } from "../models";
import type { Migration } from ".";

/** Postgres only, and only with its extension for vectors. Without it, the app compares them itself. */
export const fastSearch: Migration = {
  id: "0028-fast-search",
  optional: true,
  up: async () => {
    if (sequelize.getDialect() !== "postgres") return;
    await sequelize.query("CREATE EXTENSION IF NOT EXISTS vector");
    for (const table of ["candidate_vectors", "job_vectors"]) {
      await sequelize.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS fast vector(${SEARCH_SIZE})`);
      await sequelize.query(
        `UPDATE ${table} SET fast = embedding::text::vector WHERE fast IS NULL AND json_array_length(embedding) = ${SEARCH_SIZE}`,
      );
    }
    // Only candidates are searched. Each model has an index of its own, because its numbers mean something else.
    const searching = Object.keys(MODELS).filter((name) => MODELS[name].kind === "search");
    for (const [index, model] of searching.entries()) {
      await sequelize.query(
        `CREATE INDEX IF NOT EXISTS candidate_vectors_fast_${index + 1} ON candidate_vectors
         USING hnsw (fast vector_cosine_ops) WHERE model = '${model}'`,
      );
    }
  },
};
