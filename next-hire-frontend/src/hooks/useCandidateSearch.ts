import { useApiQuery } from "@/hooks/useApiQuery";
import { candidateSearchService } from "@/services/candidateSearchService";
import { useAccess } from "@/hooks/useAccess";

export const useCandidateStats = () => {
  const { may } = useAccess();
  const { data: stats, ...query } = useApiQuery({
    key: ["candidates", "stats"],
    load: async () => (await candidateSearchService.getCandidateStats()).data,
    enabled: may("candidate.view"),
    failureMessage: "Couldn't fetch candidate statistics",
    missingShownByPage: true,
  });
  return { stats, ...query };
};
