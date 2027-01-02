import { NO_FILTERS, type SearchFilters } from "@/components/search/searchFilters";
import type { SavedSearch } from "@/components/search/useSearchPage";
import { skillsOf } from "@/lib/candidateFields";
import type { CandidateProfile } from "@/services/candidateSearchService";
import type { JobType } from "@/services/jobService";

export interface JobFilters extends SearchFilters {
  jobType: JobType | "any";
  remoteOnly: boolean;
}

export const NO_JOB_FILTERS: JobFilters = { ...NO_FILTERS, jobType: "any", remoteOnly: false };

/** A search that is filled in and run already: jobs for the primary and secondary skills of this candidate, where they live. */
export const jobSearchFor = (candidate: CandidateProfile): { savedSearch: SavedSearch<JobFilters> } => {
  const filters = {
    ...NO_JOB_FILTERS,
    skills: skillsOf(candidate)
      .map(({ skill_name }) => skill_name)
      .join(", "),
    // The town. "Pune, Maharashtra, India" would leave out a job that only says Pune.
    location: candidate.location?.split(",")[0].trim() ?? "",
  };
  return { savedSearch: { filters, chosen: { kind: "filters", filters, page: 1 }, openSections: ["filters"] } };
};
