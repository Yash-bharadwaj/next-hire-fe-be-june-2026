import { useApiQuery } from "@/hooks/useApiQuery";
import { outputService } from "@/services/automationActivityService";
import { automationService } from "@/services/automationService";
import { templateService } from "@/services/templateService";

/** The events, fields and comparisons that automations can use. */
export const useCatalogue = () =>
  useApiQuery({
    key: ["automations", "catalogue"],
    load: automationService.getCatalogue,
    failureMessage: "Couldn't load the events",
    missingShownByPage: true,
  });

export const useAutomations = () =>
  useApiQuery({
    key: ["automations", "list"],
    load: automationService.list,
    failureMessage: "Couldn't load the automations",
    missingShownByPage: true,
  });

/** What colleagues share. */
export const useSharedAutomations = () =>
  useApiQuery({
    key: ["automations", "shared"],
    load: automationService.listShared,
    failureMessage: "Couldn't load what your colleagues share",
    missingShownByPage: true,
  });

export const useConnections = () =>
  useApiQuery({
    key: ["automations", "connections"],
    load: automationService.listConnections,
    failureMessage: "Couldn't load the connections",
    missingShownByPage: true,
  });

/** How many outputs worked, failed and so on. */
export const useOutputStats = (refreshEvery: number | false = false) =>
  useApiQuery({
    key: ["automations", "output-stats"],
    load: outputService.getStats,
    refreshEvery: () => refreshEvery,
    failureMessage: "Couldn't load the numbers",
    missingShownByPage: true,
  });

/** The person's own templates, and examples to start from. */
export const useTemplates = () =>
  useApiQuery({
    key: ["automations", "templates"],
    load: templateService.list,
    failureMessage: "Couldn't load the templates",
    refreshOnReturn: true,
    missingShownByPage: true,
  });
