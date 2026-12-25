import { useQueryClient } from "@tanstack/react-query";
import { useAction } from "@/hooks/useAction";
import { jobService, type Job } from "@/services/jobService";

/** The start of the key of every list of open jobs. */
export const OPEN_JOBS_KEY = ["open-jobs"];

/** Adds a job to the candidate's saved jobs, or takes it out. */
export const useSaveJob = () => {
  const queryClient = useQueryClient();
  const { runAndConfirm } = useAction();
  return async (job: Job, saved: boolean) => {
    const done = await runAndConfirm(() => jobService.setJobSaved(job.id, saved), {
      success: saved ? "Job saved" : "Job removed from saved jobs",
      failure: saved ? "Couldn't save job" : "Couldn't remove job from saved jobs",
    });
    if (done) await queryClient.invalidateQueries({ queryKey: OPEN_JOBS_KEY });
  };
};
