import { useApiQuery } from "@/hooks/useApiQuery";
import { reportService, type ReportQuery } from "@/services/reportService";

/** The numbers of a period, narrowed to what was chosen. */
export const useReport = (query: ReportQuery) =>
  useApiQuery({
    key: ["report", query],
    load: () => reportService.get(query),
    staysWhileLoading: true,
    failureMessage: "Couldn't load the report",
    missingShownByPage: true,
  });
