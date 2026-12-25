import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { getStatusLabel } from "@/lib/status";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { useState } from "react";
import {
  submissionService,
  Submission,
  SubmissionFilters,
  CreateSubmissionRequest,
  UpdateSubmissionStatusRequest,
} from "@/services/submissionService";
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
  const { busy, run, runAndConfirm } = useAction();

  const applyToJob = (data: CreateSubmissionRequest) =>
    run(async () => (await submissionService.createSubmission(data)).data.submission, {
      success: "Application submitted",
      failure: "Couldn't submit application",
    });

  const updateSubmissionStatus = (submissionId: string, data: UpdateSubmissionStatusRequest) =>
    run(async () => (await submissionService.updateSubmissionStatus(submissionId, data)).data.submission, {
      success: `Status changed to ${getStatusLabel("submission", data.status)}`,
      failure: "Couldn't update status",
    });

  const withdrawApplication = (submissionId: string) =>
    runAndConfirm(() => submissionService.withdrawSubmission(submissionId), {
      success: "Application withdrawn",
      failure: "Couldn't withdraw application",
    });

  return { loading: busy, applyToJob, updateSubmissionStatus, withdrawApplication };
};
