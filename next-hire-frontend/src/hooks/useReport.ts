import { useApiQuery } from "@/hooks/useApiQuery";
import { reportService, type ReportPeriod } from "@/services/reportService";

/** The numbers of a period. */
export const useReport = (period: ReportPeriod) =>
  useApiQuery({
    key: ["report", period],
    load: () => reportService.get(period),
    failureMessage: "Couldn't load the report",
    missingShownByPage: true,
  });
