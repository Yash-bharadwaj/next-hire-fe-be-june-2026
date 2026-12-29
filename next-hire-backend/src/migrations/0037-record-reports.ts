import { AgentReport, sequelize } from "../models";
import type { Migration } from ".";

/** Where agents answered while only a client had a place for that. A new database never has it. */
const BEFORE = "agent_reports";

/**
 * Agents answer on the page of any record now. The answers about clients move to
 * a table of their own. The one before stays for this update: until the new
 * version has started, the last one still reads it. A later update can drop it.
 */
export const recordReports: Migration = {
  id: "0037-record-reports",
  up: async () => {
    await AgentReport.sync();
    const tables: string[] = await sequelize.getQueryInterface().showAllTables();
    if (!tables.includes(BEFORE) || (await AgentReport.count()) > 0) return;
    const kept = "id, agent_id, status, answers, web, problem, ai, ms, created_at";
    await sequelize.query(
      `INSERT INTO record_reports (module, record_id, ${kept})
       SELECT 'client', business_partner_id, ${kept} FROM ${BEFORE}`,
    );
  },
};
