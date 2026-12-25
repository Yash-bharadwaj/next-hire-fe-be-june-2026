import { sequelize } from "../models";
import type { Migration } from ".";

/** Indexes for the columns lists are scoped and sorted by. */
export const listIndexes: Migration = {
  id: "0002-list-indexes",
  up: async () => {
    const create = (name: string, table: string, columns: string) =>
      sequelize.query(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} (${columns})`);

    await create("jobs_assigned_to", "jobs", "assigned_to");
    await create("submissions_candidate_id", "submissions", "candidate_id");
    await create("placements_vendor_id", "placements", "vendor_id");

    // Matches the order `parseListQuery` asks for. SQLite puts empty values last
    // by itself when descending, and rejects NULLS LAST in an index.
    const newestFirst =
      sequelize.getDialect() === "postgres" ? "created_at DESC NULLS LAST, id" : "created_at DESC, id";
    for (const table of ["jobs", "candidates", "business_partners", "placements", "tasks", "tickets"]) {
      await create(`${table}_newest`, table, newestFirst);
    }
  },
};
