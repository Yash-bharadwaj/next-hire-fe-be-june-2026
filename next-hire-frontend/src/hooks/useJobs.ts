import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { jobService } from "@/services/jobService";
import { useAccess } from "@/hooks/useAccess";

// KPI cards for the Jobs list page - stable regardless of whatever status/
// priority filter the list itself is currently showing (mirrors
// useCandidateStats/useBusinessPartnerStats).
export const useJobStats = () => {
  const { may } = useAccess();
  const { data: stats, ...query } = useApiQuery({
    key: ["jobs", "stats"],
    load: async () => (await jobService.getJobStats()).data,
    enabled: may("job.list"),
    failureMessage: "Couldn't fetch job statistics",
    missingShownByPage: true,
  });
  return { stats, ...query };
};

export const useJob = (jobId: string | null, isPublic: boolean = true) => {
  const { data: job, ...query } = useApiQuery({
    key: ["job", jobId, { isPublic }],
    load: async () => (await jobService.getJobById(jobId!, isPublic)).data.job,
    enabled: !!jobId,
    failureMessage: "Couldn't fetch job",
  });
  return { job, ...query };
};

export const useJobManagement = () => {
  const { busy, runAndConfirm } = useAction();

  const deleteJob = (jobId: string) =>
    runAndConfirm(() => jobService.deleteJob(jobId), {
      success: "Job deleted",
      failure: "Couldn't delete job",
    });

  return { loading: busy, deleteJob };
};
