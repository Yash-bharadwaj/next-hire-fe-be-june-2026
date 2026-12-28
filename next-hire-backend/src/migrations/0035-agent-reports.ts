import { AgentReport } from "../models";
import type { Migration } from ".";

/** What agents find out about a client, for "What's New" on its page. Only adds. */
export const agentReports: Migration = {
  id: "0035-agent-reports",
  up: async () => {
    await AgentReport.sync();
  },
};
