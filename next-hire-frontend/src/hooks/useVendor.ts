import { useAction } from "@/hooks/useAction";
import { useState } from "react";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import {
  vendorService,
  Job,
  Candidate,
  CreateCandidateRequest,
  UpdateCandidateRequest,
} from "@/services/vendorService";
import { useAccess } from "@/hooks/useAccess";

export const VENDOR_JOBS_KEY = ["vendor-jobs"];

// Hook for managing vendor jobs
export const useVendorJobs = (
  initialFilters: {
    page?: number;
    limit?: number;
    salary_min?: number;
    salary_max?: number;
    experience_min?: number;
    experience_max?: number;
    location?: string;
    skills?: string;
    search?: string;
    job_type?: Job["job_type"];
    remote_work_allowed?: boolean;
  } = {},
) => {
  const { may } = useAccess();
  const [filters, setFilters] = useState(initialFilters);
  const query = usePagedQuery({
    key: VENDOR_JOBS_KEY,
    filters: may("job.browseAsVendor") ? filters : null,
    load: (searchFilters) => vendorService.getJobs(searchFilters),
    failureMessage: "Couldn't fetch jobs",
  });

  return {
    jobs: (query.data?.jobs ?? []) as Job[],
    loading: query.loading,
    error: query.error,
    pagination: query.pagination,
    filters,
    searchJobs: setFilters,
    refresh: query.refresh,
  };
};

// Hook for managing vendor candidates
export const useVendorCandidates = (
  initialFilters: {
    page?: number;
    limit?: number;
    experience_min?: number;
    experience_max?: number;
    availability_status?: "available" | "not_available" | "interviewing";
    skills?: string;
    search?: string;
  } = {},
) => {
  const { may } = useAccess();
  const [filters, setFilters] = useState(initialFilters);
  const { busy, run, runAndConfirm } = useAction();
  const query = usePagedQuery({
    key: ["vendor-candidates"],
    filters: may("candidate.manageOwnPool") ? filters : null,
    load: (searchFilters) => vendorService.getCandidates(searchFilters),
    failureMessage: "Couldn't fetch candidates",
  });
  const { refresh } = query;

  const createCandidate = async (data: CreateCandidateRequest) => {
    const response = await run(() => vendorService.createCandidate(data), {
      success: "Candidate created",
      failure: "Couldn't create candidate",
    });
    if (response) refresh();
    return response?.data ?? null;
  };

  const updateCandidate = async (candidateId: string, data: UpdateCandidateRequest) => {
    const response = await run(() => vendorService.updateCandidate(candidateId, data), {
      success: "Candidate updated",
      failure: "Couldn't update candidate",
    });
    if (response) refresh();
    return response?.data ?? null;
  };

  const deleteCandidate = async (candidateId: string) => {
    const deleted = await runAndConfirm(() => vendorService.deleteCandidate(candidateId), {
      success: "Candidate removed from your pool",
      failure: "Couldn't delete candidate",
    });
    if (deleted) refresh();
    return deleted;
  };

  return {
    candidates: (query.data?.candidates ?? []) as Candidate[],
    loading: query.loading,
    /** While adding, changing or removing someone. */
    busy,
    error: query.error,
    pagination: query.pagination,
    filters,
    createCandidate,
    updateCandidate,
    deleteCandidate,
    searchCandidates: setFilters,
    refresh,
  };
};
