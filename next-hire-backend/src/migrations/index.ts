import { DataTypes, ModelAttributeColumnOptions, QueryTypes } from "sequelize";
import { createMissingDatabase, DATABASES, inDatabase } from "../config/database";
import { applyAssociations, sequelize } from "../models";
import { logger } from "../utils/logger";
import { baseline } from "./0001-baseline";
import { listIndexes } from "./0002-list-indexes";
import { vectorSearch } from "./0003-vector-search";
import { textSearchIndexes } from "./0004-text-search-indexes";
import { countryNames } from "./0005-country-names";
import { savedJobs } from "./0006-saved-jobs";
import { sessionVersion } from "./0007-session-version";
import { automations } from "./0008-automations";
import { timedAutomations } from "./0009-timed-automations";
import { automationTemplates } from "./0010-automation-templates";
import { automationNumbers } from "./0011-automation-numbers";
import { importedRecords } from "./0012-imported-records";
import { automationVersions } from "./0013-automation-versions";
import { incomingData } from "./0014-incoming-data";
import { integrations } from "./0015-integrations";
import { ownIntegrations } from "./0016-own-integrations";
import { fetchedData } from "./0017-fetched-data";
import { salaryCurrency } from "./0018-salary-currency";
import { sentEmails } from "./0019-sent-emails";
import { hiredCandidates } from "./0020-hired-candidates";
import { calendarAccounts } from "./0021-calendar-accounts";
import { calendarLinks } from "./0022-calendar-links";
import { calendarLinkSince } from "./0023-calendar-link-since";
import { team } from "./0024-team";
import { confidentialJobs } from "./0025-confidential-jobs";
import { companies } from "./0026-companies";
import { searchVectors } from "./0027-search-vectors";
import { fastSearch } from "./0028-fast-search";
import { commissionAmounts } from "./0029-commission-amounts";
import { liveAccounts } from "./0030-live-accounts";
import { separateCompanies } from "./0031-separate-companies";
import { companyDetails } from "./0032-company-details";
import { defaultModels } from "./0033-default-models";
import { jobTerms } from "./0034-job-terms";
import { agentReports } from "./0035-agent-reports";
import { candidatesWithoutEmail } from "./0036-candidates-without-email";
import { recordReports } from "./0037-record-reports";
import { agentTriggers } from "./0038-agent-triggers";
import { interviewDetails } from "./0039-interview-details";
import { placementTypes } from "./0040-placement-types";
import { withdrawnSubmissions } from "./0041-withdrawn-submissions";

/**
 * Database changes, each applied once per database and in this order. There are
 * two databases (see config/database.ts), and each gets every change.
 *
 * To change the database: add a file here with the next number, then add it to
 * the end of the list. Never edit or reorder one that has already been deployed.
 * A new database is created from the current models by the baseline, so later
 * migrations must also work when their change is already there (IF NOT EXISTS,
 * or `addColumnIfMissing`).
 */
export interface Migration {
  id: string;
  /**
   * Only for speed-ups the app works without, such as a Postgres extension the
   * server may not offer. A failure is logged and tried again at the next start;
   * any other failure stops the server.
   */
  optional?: boolean;
  up: () => Promise<void>;
}

const migrations: Migration[] = [
  baseline,
  listIndexes,
  vectorSearch,
  textSearchIndexes,
  countryNames,
  savedJobs,
  sessionVersion,
  automations,
  timedAutomations,
  automationTemplates,
  automationNumbers,
  importedRecords,
  automationVersions,
  incomingData,
  integrations,
  ownIntegrations,
  fetchedData,
  salaryCurrency,
  sentEmails,
  hiredCandidates,
  calendarAccounts,
  calendarLinks,
  calendarLinkSince,
  team,
  confidentialJobs,
  companies,
  searchVectors,
  fastSearch,
  commissionAmounts,
  liveAccounts,
  separateCompanies,
  companyDetails,
  defaultModels,
  jobTerms,
  agentReports,
  candidatesWithoutEmail,
  recordReports,
  agentTriggers,
  interviewDetails,
  placementTypes,
  withdrawnSubmissions,
];

const TABLE = "schema_migrations";
// Any fixed number works, as long as nothing else on this database uses it.
const LOCK_KEY = 727_001;

export const addColumnIfMissing = async (table: string, column: string, definition: ModelAttributeColumnOptions) => {
  const queryInterface = sequelize.getQueryInterface();
  const columns = await queryInterface.describeTable(table);
  if (!columns[column]) await queryInterface.addColumn(table, column, definition);
};

const applyPending = async () => {
  await sequelize.query(
    `CREATE TABLE IF NOT EXISTS ${TABLE} (id VARCHAR(255) PRIMARY KEY, applied_at VARCHAR(40) NOT NULL)`,
  );
  const rows = await sequelize.query<{ id: string }>(`SELECT id FROM ${TABLE}`, {
    type: QueryTypes.SELECT,
  });
  const applied = new Set(rows.map((row) => row.id));

  for (const migration of migrations) {
    if (applied.has(migration.id)) continue;
    logger.info(`Applying database change ${migration.id}`);
    try {
      await migration.up();
    } catch (error) {
      logger.error(`Database change ${migration.id} failed`, error);
      if (migration.optional) continue;
      throw error;
    }
    await sequelize.query(`INSERT INTO ${TABLE} (id, applied_at) VALUES (:id, :appliedAt)`, {
      replacements: { id: migration.id, appliedAt: new Date().toISOString() },
    });
  }
};

/** Applies every change the chosen database doesn't have yet. Throws if one fails. */
export const runMigrations = async () => {
  applyAssociations();
  if (sequelize.getDialect() !== "postgres") return applyPending();

  // Two servers can start at the same moment during a deployment. The second
  // waits here until the first has finished, then finds nothing left to do.
  await sequelize.transaction(async (transaction) => {
    await sequelize.query(`SELECT pg_advisory_xact_lock(${LOCK_KEY})`, { transaction });
    await applyPending();
  });
};

/**
 * Model columns the database doesn't have, as "table.column". Lists a change
 * made to a model without a migration to go with it.
 */
export const findMissingColumns = async (): Promise<string[]> => {
  const queryInterface = sequelize.getQueryInterface();
  const missing: string[] = [];
  for (const model of Object.values(sequelize.models)) {
    const table = String(model.getTableName());
    const columns = await queryInterface.describeTable(table);
    for (const attribute of Object.values(model.getAttributes())) {
      const name = attribute.field!;
      if (!(attribute.type instanceof DataTypes.VIRTUAL) && !columns[name]) missing.push(`${table}.${name}`);
    }
  }
  return missing;
};

/**
 * Brings every database up to date, and does `also` for each. The demo data
 * goes first, because the live database takes its first accounts from there.
 */
export const prepareDatabases = async (also: () => Promise<unknown>) => {
  await createMissingDatabase();
  for (const database of [...DATABASES].reverse()) {
    await inDatabase(database, async () => {
      await sequelize.authenticate();
      logger.info(`Connected to the ${database} database`);
      await runMigrations();
      await also();
    });
  }
};
