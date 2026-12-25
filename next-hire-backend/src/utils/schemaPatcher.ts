import { DataType, DataTypes, Model, ModelStatic, QueryTypes } from "sequelize";
import { CandidateSkill, sequelize, Submission } from "../models";
import { logger } from "./logger";
import { EMBEDDING_DIMENSIONS } from "../services/aiParsingService";

/**
 * Used only by the migrations in src/migrations. Don't add to this file: write
 * a new migration instead.
 *
 * Lightweight, idempotent schema guards for environments that already have data.
 * SQLite cannot alter tables in-place when duplicate values violate constraints,
 * so we add/patch columns manually before Sequelize sync runs.
 */
export const ensureCandidateCreatedByColumn = async () => {
  const queryInterface = sequelize.getQueryInterface();

  try {
    const tables: string[] = await queryInterface.showAllTables();
    if (!tables.includes("candidates")) {
      logger.warn('Skipping ensureCandidateCreatedByColumn: "candidates" table not found yet.');
      return;
    }

    const tableDefinition = await queryInterface.describeTable("candidates");

    if (tableDefinition.created_by) {
      return; // Column already exists
    }

    logger.info("Adding candidates.created_by column (vendor support)");

    await queryInterface.addColumn("candidates", "created_by", {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: "users",
        key: "id",
      },
      onDelete: "SET NULL",
    });

    // Backfill existing records so legacy candidate accounts continue to work
    await queryInterface.sequelize.query("UPDATE candidates SET created_by = user_id WHERE created_by IS NULL");

    logger.info("candidates.created_by column created and backfilled");
  } catch (error) {
    logger.error("ensureCandidateCreatedByColumn failed", error);
    throw error;
  }
};

/**
 * Ensure JSON/text columns exist for jobs and submissions (notes/attachments).
 * Designed to be idempotent and safe for SQLite.
 */
export const ensureJobAndSubmissionJsonColumns = async () => {
  const queryInterface = sequelize.getQueryInterface();

  const ensureColumn = async (table: string, column: string, type: DataType, defaultValue: string) => {
    const tables: string[] = await queryInterface.showAllTables();
    if (!tables.includes(table)) {
      logger.warn(`Skipping column check: table "${table}" not found yet.`);
      return;
    }

    const tableDefinition = await queryInterface.describeTable(table);
    if (tableDefinition[column]) return;
    logger.info(`Adding ${table}.${column} column`);
    await queryInterface.addColumn(table, column, {
      type,
      allowNull: true,
      defaultValue,
    });
    logger.info(`Added ${table}.${column}`);
  };

  try {
    await ensureColumn("jobs", "notes_history", DataTypes.TEXT, "[]");
    await ensureColumn("jobs", "attachments", DataTypes.TEXT, "[]");
    await ensureColumn("submissions", "notes_history", DataTypes.TEXT, "[]");
    await ensureColumn("submissions", "attachments", DataTypes.TEXT, "[]");
  } catch (error) {
    logger.error("ensureJobAndSubmissionJsonColumns failed", error);
    throw error;
  }
};

interface TableIndex {
  name?: string;
  unique?: boolean;
  fields?: { attribute?: string; column?: string }[];
}

const indexedColumns = (index: TableIndex) => index.fields?.map((field) => field.attribute || field.column) ?? [];

/**
 * Recreates a SQLite table from its model and puts every row back. SQLite can't
 * drop a unique rule that was part of the original table, so this is the only
 * way to remove one. All columns the model knows are kept.
 */
const rebuildTable = async (model: ModelStatic<Model>) => {
  const table = model.getTableName() as string;
  const backup = `${table}_backup`;
  const countRows = async (name: string): Promise<number> => {
    const [row] = await sequelize.query<{ total: number | string }>(`SELECT COUNT(*) AS total FROM ${name}`, {
      type: QueryTypes.SELECT,
    });
    return Number(row.total);
  };

  await sequelize.query("PRAGMA foreign_keys=OFF;");
  try {
    await sequelize.query(`CREATE TABLE IF NOT EXISTS ${backup} AS SELECT * FROM ${table};`);
    const queryInterface = sequelize.getQueryInterface();
    const oldColumns = Object.keys(await queryInterface.describeTable(backup));
    await queryInterface.dropTable(table);
    await model.sync();

    const newColumns = await queryInterface.describeTable(table);
    const columns = oldColumns.filter((column) => column in newColumns).join(",");
    await sequelize.query(`INSERT OR IGNORE INTO ${table} (${columns}) SELECT ${columns} FROM ${backup};`);

    const [before, after] = [await countRows(backup), await countRows(table)];
    if (before === after) {
      await sequelize.query(`DROP TABLE ${backup};`);
    } else {
      logger.warn(
        `${before - after} duplicate rows were left out of ${table}. The original rows are kept in ${backup}.`,
      );
    }
  } finally {
    await sequelize.query("PRAGMA foreign_keys=ON;");
  }
};

/**
 * Ensure candidate_skills schema/indexes are correct.
 * If we detect a legacy unique index on candidate_id (SQLite autoindex), rebuild the table
 * without that constraint and add the intended composite unique index (candidate_id, skill_name).
 */
export const ensureCandidateSkillsSchema = async () => {
  const queryInterface = sequelize.getQueryInterface();
  try {
    const tables: string[] = await queryInterface.showAllTables();
    if (!tables.includes("candidate_skills")) {
      logger.warn('Skipping ensureCandidateSkillsSchema: "candidate_skills" table not found yet.');
      return;
    }

    const indexes = (await queryInterface.showIndex("candidate_skills")) as TableIndex[];
    const hasBadUnique = indexes.some((idx) => {
      const fields = indexedColumns(idx);
      return (
        idx.unique &&
        fields.length === 1 &&
        fields[0] === "candidate_id" &&
        String(idx.name || "").startsWith("sqlite_autoindex")
      );
    });

    // Rebuild table if there is an immutable autoindex on candidate_id
    if (hasBadUnique) {
      logger.warn("Rebuilding candidate_skills to remove legacy unique constraint on candidate_id");
      await rebuildTable(CandidateSkill);
      logger.info("candidate_skills table rebuilt without legacy unique constraint");
      return;
    }

    // Ensure composite unique index exists (idempotent)
    const hasComposite = indexes.some((idx) => {
      const fields = indexedColumns(idx);
      return idx.unique && fields.length === 2 && fields.includes("candidate_id") && fields.includes("skill_name");
    });

    if (!hasComposite) {
      logger.info("Adding composite unique index on candidate_skills (candidate_id, skill_name)");
      await queryInterface.addIndex("candidate_skills", ["candidate_id", "skill_name"], {
        unique: true,
        name: "candidate_skills_candidate_id_skill_name",
      });
    }
  } catch (error) {
    logger.error("ensureCandidateSkillsSchema failed", error);
    throw error;
  }
};

/**
 * On Postgres, enable pgvector and add a shadow `embedding_vector` column +
 * HNSW cosine index on candidates/jobs for fast similarity search. The
 * portable `embedding` TEXT (JSON) column is created by sequelize.sync and
 * is the source of truth on SQLite; this is purely additive and idempotent.
 * No-op on SQLite (dev), where matching falls back to in-memory cosine similarity.
 */
export const ensurePgVectorSupport = async () => {
  if (sequelize.getDialect() !== "postgres") return;

  try {
    await sequelize.query("CREATE EXTENSION IF NOT EXISTS vector");

    for (const table of ["candidates", "jobs"]) {
      await sequelize.query(
        `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS embedding_vector vector(${EMBEDDING_DIMENSIONS})`,
      );
      await sequelize.query(
        `CREATE INDEX IF NOT EXISTS ${table}_embedding_idx ON ${table} USING hnsw (embedding_vector vector_cosine_ops)`,
      );
    }

    logger.info("pgvector extension, embedding_vector columns, and HNSW indexes are ready");
  } catch (error) {
    logger.error("ensurePgVectorSupport failed", error);
    throw error;
  }
};

/**
 * Ensure candidates.embedding / jobs.embedding (JSON-encoded number[] vector)
 * exist. Portable across SQLite/Postgres - the Postgres-only shadow
 * `embedding_vector` column is handled separately by ensurePgVectorSupport.
 */
export const ensureEmbeddingColumns = async () => {
  const queryInterface = sequelize.getQueryInterface();

  try {
    const tables: string[] = await queryInterface.showAllTables();

    for (const table of ["candidates", "jobs"]) {
      if (!tables.includes(table)) {
        logger.warn(`Skipping ensureEmbeddingColumns: "${table}" table not found yet.`);
        continue;
      }

      const tableDefinition = await queryInterface.describeTable(table);
      if (tableDefinition.embedding) continue;

      logger.info(`Adding ${table}.embedding column (vector embedding for semantic matching)`);
      await queryInterface.addColumn(table, "embedding", {
        type: DataTypes.TEXT,
        allowNull: true,
      });
    }
  } catch (error) {
    logger.error("ensureEmbeddingColumns failed", error);
    throw error;
  }
};

/**
 * Ensure users.profile_image_url exists (profile photo uploads, all roles).
 */
export const ensureUserProfileImageColumn = async () => {
  const queryInterface = sequelize.getQueryInterface();

  try {
    const tables: string[] = await queryInterface.showAllTables();
    if (!tables.includes("users")) {
      logger.warn('Skipping ensureUserProfileImageColumn: "users" table not found yet.');
      return;
    }

    const tableDefinition = await queryInterface.describeTable("users");
    if (tableDefinition.profile_image_url) {
      return; // Column already exists
    }

    logger.info("Adding users.profile_image_url column (profile photo upload)");
    await queryInterface.addColumn("users", "profile_image_url", {
      type: DataTypes.STRING,
      allowNull: true,
    });
  } catch (error) {
    logger.error("ensureUserProfileImageColumn failed", error);
    throw error;
  }
};

/**
 * Ensure submissions schema/indexes are correct.
 * Some legacy schemas created immutable autoindexes on job_id and candidate_id individually,
 * which block multiple applications per candidate across different jobs.
 *
 * We detect this and rebuild the table while preserving existing data.
 */
export const ensureSubmissionsSchema = async () => {
  const queryInterface = sequelize.getQueryInterface();
  try {
    const tables: string[] = await queryInterface.showAllTables();
    if (!tables.includes("submissions")) {
      logger.warn('Skipping ensureSubmissionsSchema: "submissions" table not found yet.');
      return;
    }

    const indexes = (await queryInterface.showIndex("submissions")) as TableIndex[];

    const hasBadAutoIndex = indexes.some((idx) => {
      const name = String(idx.name || "");
      const fields = indexedColumns(idx);
      // Detect legacy unique indexes on job_id or candidate_id only
      return (
        idx.unique &&
        name.startsWith("sqlite_autoindex_submissions_") &&
        fields.length === 1 &&
        (fields[0] === "job_id" || fields[0] === "candidate_id")
      );
    });

    if (!hasBadAutoIndex) {
      return;
    }

    logger.warn("Rebuilding submissions to remove legacy unique constraints on job_id/candidate_id");

    await rebuildTable(Submission);
    logger.info("submissions table rebuilt without legacy unique constraints");
  } catch (error) {
    logger.error("ensureSubmissionsSchema failed", error);
    throw error;
  }
};

/** Gives every row of a table that has no readable number yet the next free one, oldest first. */
const numberUnnumberedRows = async (table: string, column: string, prefix: string, width: number) => {
  const rows = await sequelize.query<{ id: string }>(
    `SELECT id FROM ${table} WHERE ${column} IS NULL ORDER BY created_at ASC`,
    { type: QueryTypes.SELECT },
  );
  if (rows.length === 0) return;

  const [last] = await sequelize.query<{ value: string }>(
    `SELECT ${column} AS value FROM ${table} WHERE ${column} LIKE :pattern ORDER BY ${column} DESC LIMIT 1`,
    { type: QueryTypes.SELECT, replacements: { pattern: `${prefix}%` } },
  );
  let next = (last && parseInt(last.value.slice(prefix.length), 10)) || 0;
  for (const row of rows) {
    next += 1;
    await sequelize.query(`UPDATE ${table} SET ${column} = :number WHERE id = :id`, {
      replacements: { number: `${prefix}${String(next).padStart(width, "0")}`, id: row.id },
    });
  }
  logger.info(`Backfilled ${rows.length} ${column}(s)`);
};

export const ensureHumanReadableIds = async () => {
  const year = new Date().getFullYear();
  try {
    await numberUnnumberedRows("candidates", "candidate_id", `CAND-${year}-`, 4);
    await numberUnnumberedRows("jobs", "job_id", `JOB-${year}-`, 3);
    await numberUnnumberedRows("submissions", "submission_id", "SUB-", 4);
    await numberUnnumberedRows("interviews", "interview_id", "INT-", 4);
  } catch (error) {
    logger.error("ensureHumanReadableIds failed", error);
    throw error;
  }
};

// Tasks moved from pending/cancelled to not_started/not_applicable (clearer
// wording for the shared ToDo system used across Jobs/Submissions/
// Placements/Interviews/BusinessPartners). Adds the new ENUM values, then
// backfills existing rows so old/new vocabulary never mixes in the UI.
export const ensureNewTaskStatuses = async () => {
  try {
    const dialect = sequelize.getDialect();
    if (dialect === "postgres") {
      for (const status of ["not_started", "not_applicable"]) {
        try {
          await sequelize.query(`ALTER TYPE "enum_tasks_status" ADD VALUE IF NOT EXISTS '${status}'`);
        } catch (e) {
          logger.warn(`Could not add status '${status}' to task enum: ${(e as Error).message}`);
        }
      }
      logger.info("New task statuses ensured in PostgreSQL ENUM");
    }

    await sequelize.query(`UPDATE tasks SET status = 'not_started' WHERE status = 'pending'`);
    await sequelize.query(`UPDATE tasks SET status = 'not_applicable' WHERE status = 'cancelled'`);
  } catch (error) {
    logger.error("ensureNewTaskStatuses failed", error);
    throw error;
  }
};

export const ensureNewSubmissionStatuses = async () => {
  const newStatuses = ["new_candidate", "initial_scanning", "first_round", "technical_round", "final_round"];
  try {
    const dialect = sequelize.getDialect();
    if (dialect === "postgres") {
      for (const status of newStatuses) {
        try {
          await sequelize.query(`ALTER TYPE "enum_submissions_status" ADD VALUE IF NOT EXISTS '${status}'`);
        } catch (e) {
          logger.warn(`Could not add status '${status}' to enum: ${(e as Error).message}`);
        }
      }
      logger.info("New submission statuses ensured in PostgreSQL ENUM");
    }
    // SQLite handles it via sync ALTER
  } catch (error) {
    logger.error("ensureNewSubmissionStatuses failed", error);
    throw error;
  }
};
