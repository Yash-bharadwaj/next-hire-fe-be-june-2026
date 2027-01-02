import { AI_TIMEOUT_MS, apiClient } from "@/lib/api";
import type { FilledPlace, WebSources } from "@/services/templateService";

/** One of the person's agents on the page of a record, with what it said about that record. */
export interface AgentReport {
  agent: {
    id: string;
    name: string;
    description: string | null;
    /** The part of the page that it keeps up to date, such as "whats_new". Others work when they are asked. */
    shown_in: string | null;
    /** The tab of the page that holds its answers. Empty: the usual one. */
    section?: string | null;
    /** Its answer also opens in a popup. */
    popup?: boolean;
  };
  answers: FilledPlace[];
  web: WebSources | null;
  answered_at: string | null;
  /** Why it had no answer the last time. */
  problem: { title: string; advice: string } | null;
  /** An event started it, and it hasn't answered yet. With `at`: it is asked again only then, because of `why`. */
  started: { at: string | null; why?: string | null } | null;
  /** It keeps a part of the page up to date, and was never asked, or a day ago, or was changed since. */
  is_due: boolean;
}

export interface AgentReports {
  reports: AgentReport[];
  can_use_ai: boolean;
}

const pathOf = (module: string, recordId: string) => `/agent-reports/${module}/${recordId}`;

export const agentReportService = {
  list: async (module: string, recordId: string) =>
    (await apiClient.get<AgentReports>(pathOf(module, recordId))).data.data!,
  /** Asks the agent now. That takes up to a minute. */
  ask: async (module: string, recordId: string, agentId: string) =>
    (await apiClient.post<{ report: AgentReport }>(`${pathOf(module, recordId)}/${agentId}`, {}, AI_TIMEOUT_MS)).data
      .data!.report,
};
