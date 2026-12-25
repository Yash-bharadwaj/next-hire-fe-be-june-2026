import { sequelize } from "../models";
import type { Migration } from ".";

const SEARCHED_COLUMNS: Record<string, string[]> = {
  jobs: ["title", "company_name", "location", "description"],
  candidates: ["first_name", "last_name", "location", "bio"],
  users: ["email"],
  business_partners: ["name"],
};

/** Postgres only: lets "contains" searches use an index instead of reading every row. */
export const textSearchIndexes: Migration = {
  id: "0004-text-search-indexes",
  optional: true,
  up: async () => {
    if (sequelize.getDialect() !== "postgres") return;
    await sequelize.query("CREATE EXTENSION IF NOT EXISTS pg_trgm");
    for (const [table, columns] of Object.entries(SEARCHED_COLUMNS)) {
      const list = columns.map((column) => `${column} gin_trgm_ops`).join(", ");
      await sequelize.query(`CREATE INDEX IF NOT EXISTS ${table}_text_search ON ${table} USING gin (${list})`);
    }
  },
};
