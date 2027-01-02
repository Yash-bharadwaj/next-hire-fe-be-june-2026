import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccess } from "@/hooks/useAccess";
import { getErrorMessage } from "@/lib/errors";
import { agentReportService, type AgentReport, type AgentReports } from "@/services/agentReportService";

/** How it goes with an agent that was asked on this page: it works, or couldn't be reached. */
interface Asked {
  isBusy: boolean;
  failure?: string;
}

/** An agent on the page of a record, its last answer, and how it is doing right now. */
export type RecordAgent = AgentReport & Asked;

/** Often enough to see an answer as it comes in. */
const LOOK_EVERY = 4_000;

/** An event has started it, and its answer is about to come. */
const isOnItsWay = ({ started }: AgentReport) => !!started && !started.at;

/** The person's own agents for a record, and what they said about it. */
export const useRecordAgents = (module: string, recordId?: string) => {
  const { may } = useAccess();
  const queryClient = useQueryClient();
  const [popupId, setPopupId] = useState<string>();
  const [asked, setAsked] = useState<Record<string, Asked>>({});
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["agent-reports", module, recordId],
    queryFn: () => agentReportService.list(module, recordId!),
    enabled: !!recordId && may("automation.use"),
    refetchInterval: ({ state }) => !!state.data?.reports.some(isOnItsWay) && LOOK_EVERY,
  });

  const ask = useCallback(
    async (agentId: string) => {
      if (!recordId) return;
      const note = (how: Asked) => setAsked((all) => ({ ...all, [agentId]: how }));
      note({ isBusy: true });
      try {
        const report = await agentReportService.ask(module, recordId, agentId);
        queryClient.setQueryData<AgentReports>(
          ["agent-reports", module, recordId],
          (known) =>
            known && { ...known, reports: known.reports.map((one) => (one.agent.id === agentId ? report : one)) },
        );
        note({ isBusy: false });
      } catch (reason) {
        note({ isBusy: false, failure: getErrorMessage(reason, "Couldn't ask the agent") });
      }
    },
    [module, recordId, queryClient],
  );

  const agents = data?.reports.map((report): RecordAgent => {
    const { isBusy, failure } = asked[report.agent.id] ?? { isBusy: false };
    return { ...report, isBusy: isBusy || isOnItsWay(report), failure };
  });
  return {
    /** Missing until they are loaded. */
    agents,
    /** Whether the company has an AI model for agents. */
    canAsk: !!data?.can_use_ai,
    ask,
    /** Asks an agent because somebody pressed its name or Run, so its popup may open. */
    run: ({ id, popup }: AgentReport["agent"]) => {
      if (popup) setPopupId(id);
      void ask(id);
    },
    /** The agent whose answer is open in a popup. */
    popupId,
    closePopup: () => setPopupId(undefined),
    loading: isLoading,
    error,
    retry: refetch,
  };
};

export type RecordAgents = ReturnType<typeof useRecordAgents>;

/** Those that answer on this tab. The main one also has those that don't say where. */
export const onTab = ({ agents = [] }: RecordAgents, tab: string, isMain: boolean) =>
  agents.filter(({ agent }) => !agent.shown_in && (agent.section ? agent.section === tab : isMain));
