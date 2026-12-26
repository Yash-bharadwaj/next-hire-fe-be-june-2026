import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useApiQuery } from "@/hooks/useApiQuery";
import { aiService, type AiSetup } from "@/services/aiService";

/** How often to look while search data is being prepared. */
const LOOK_EVERY = 10_000;
const isPreparing = (ai?: AiSetup) => {
  const progress = ai?.manage?.search_data;
  return !!progress && progress.ready < progress.total;
};

/** Which AI does what for the company, and for a manager also the keys, prices and limits. */
export const useAi = () =>
  useApiQuery({
    key: ["ai", "setup"],
    load: aiService.get,
    failureMessage: "Couldn't load the AI models",
    missingShownByPage: true,
    refreshOnReturn: true,
    refreshEvery: (ai) => isPreparing(ai) && LOOK_EVERY,
  });

export const useAiUsage = (month: string) =>
  useApiQuery({
    key: ["ai", "usage", month],
    load: () => aiService.getUsage(month),
    failureMessage: "Couldn't load what was used",
    missingShownByPage: true,
    refreshOnReturn: true,
  });

export const useAiChanges = () =>
  useApiQuery({
    key: ["ai", "changes"],
    load: aiService.listChanges,
    failureMessage: "Couldn't load the history",
    missingShownByPage: true,
  });

/** After a change, everything that depends on the AI is loaded again: also what the event editor offers. */
export const useRefreshAi = () => {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["ai"] }),
      queryClient.invalidateQueries({ queryKey: ["automations"] }),
    ]);
  }, [queryClient]);
};
