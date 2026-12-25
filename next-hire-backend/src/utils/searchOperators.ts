import { Op, literal, where } from "sequelize";
import { sequelize } from "../config/database";

// SQLite has no ILIKE operator (it errors with a syntax error), and its
// default LIKE is already case-insensitive for ASCII. Postgres needs
// ILIKE for case-insensitive matching. Pick the right operator per dialect
// so search filters work in both dev (SQLite) and production (Postgres).
export const likeOp = sequelize.getDialect() === "postgres" ? Op.iLike : Op.like;

/**
 * Condition matching rows where most of `terms` (more than half) appear in
 * at least one of `columns`. Requiring every term is too strict for
 * natural-language queries, and accepting any single one ("engineer") is too
 * loose. `columns` must be trusted, already-quoted SQL identifiers; `terms`
 * are user input and are escaped here.
 */
export const matchMostTerms = (columns: string[], terms: string[]) => {
  const like = sequelize.getDialect() === "postgres" ? "ILIKE" : "LIKE";
  const hits = terms.map((term) => {
    const pattern = sequelize.escape(`%${term}%`);
    const anyColumn = columns.map((column) => `${column} ${like} ${pattern}`).join(" OR ");
    return `CASE WHEN ${anyColumn} THEN 1 ELSE 0 END`;
  });
  return where(literal(`(${hits.join(" + ")})`), {
    [Op.gte]: Math.floor(terms.length / 2) + 1,
  });
};
