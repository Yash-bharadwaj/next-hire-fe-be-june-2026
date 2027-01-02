import { useAction } from "@/hooks/useAction";
import { useConfirm } from "@/hooks/use-confirm";
import { useApiQuery } from "@/hooks/useApiQuery";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { useState } from "react";
import { submissionService, Submission, SubmissionFilters } from "@/services/submissionService";
import { useAccess } from "@/hooks/useAccess";

export const useSubmissions = (initialFilters: SubmissionFilters = {}) => {
  const { may } = useAccess();
  const [filters, setFilters] = useState<SubmissionFilters>(initialFilters);
  const isCandidate = may("submission.listOwn");

  const query = usePagedQuery({
    key: ["my-submissions", isCandidate],
    // Recruiters have their own list, so there is nothing to load for them.
    filters: isCandidate || may("submission.listSent") ? filters : null,
    load: (searchFilters: SubmissionFilters) =>
      isCandidate
        ? submissionService.getCandidateSubmissions(searchFilters)
        : submissionService.getVendorSubmissions(searchFilters),
    failureMessage: "Couldn't fetch submissions",
  });

  return {
    submissions: (query.data?.submissions ?? []) as Submission[],
    loading: query.loading,
    error: query.error,
    pagination: query.pagination,
    filters,
    searchSubmissions: setFilters,
    refresh: query.refresh,
  };
};

export const useSubmission = (submissionId: string | undefined) => {
  const { data: submission, ...query } = useApiQuery({
    key: ["submission", submissionId],
    load: async () => (await submissionService.getSubmissionById(submissionId!)).data.submission,
    enabled: !!submissionId,
    failureMessage: "Couldn't load submission",
  });
  return { submission, ...query };
};

export const useSubmissionManagement = () => {
  const { busy, runAndConfirm } = useAction();
  const confirm = useConfirm();

  /** Asks first. True when it was done. */
  const withdrawApplication = async (submissionId: string): Promise<boolean> => {
    const isAgreed = await confirm({
      title: "Withdraw this application?",
      description: "A planned interview is cancelled. Only the recruiter can open the application again.",
      confirmText: "Withdraw",
      variant: "destructive",
    });
    if (!isAgreed) return false;
    return runAndConfirm(() => submissionService.withdrawSubmission(submissionId), {
      success: "Application withdrawn",
      failure: "Couldn't withdraw the application",
    });
  };

  return { loading: busy, withdrawApplication };
};
