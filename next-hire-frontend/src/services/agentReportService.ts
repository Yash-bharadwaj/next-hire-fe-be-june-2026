import { AI_TIMEOUT_MS, apiClient } from "@/lib/api";
import type { FilledPlace, WebSources } from "@/services/templateService";

/** What one of the person's agents found out about a business partner. */
export interface AgentReport {
  agent: { id: string; name: string; description: string | null };
  answers: FilledPlace[];
  web: WebSources | null;
  answered_at: string | null;
  /** Why it had no answer the last time. */
  problem: { title: string; advice: string } | null;
  /** It was never asked, or a day ago, or was changed since. */
  is_due: boolean;
}

const pathOf = (partnerId: string) => `/business-partners/${partnerId}/reports`;

export const agentReportService = {
  list: async (partnerId: string) =>
    (await apiClient.get<{ reports: AgentReport[]; can_use_ai: boolean }>(pathOf(partnerId))).data.data!,
  /** Asks the agent now. That takes up to a minute. */
  ask: async (partnerId: string, agentId: string) =>
    (await apiClient.post<{ report: AgentReport }>(`${pathOf(partnerId)}/${agentId}`, {}, AI_TIMEOUT_MS)).data.data!
      .report,
};
