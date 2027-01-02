import { Briefcase, Globe } from "lucide-react";
import { NO_JOB_FILTERS, type JobFilters } from "@/components/search/jobFilters";
import { JobResultCard } from "@/components/search/JobResultCard";
import { AiSearchBox, SearchPanel } from "@/components/search/SearchPanel";
import { SearchResults } from "@/components/search/SearchResults";
import {
  describeFilters,
  toSearchParams,
  type FilterChip,
  type SearchRequest,
} from "@/components/search/searchFilters";
import { useSearchPage } from "@/components/search/useSearchPage";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/badge";
import { DEFAULT_PAGE_SIZE } from "@/lib/constants";
import { formatCount } from "@/lib/format";
import { getStatusLabel, statusOptions } from "@/lib/status";
import { jobService, type AiJobSearchExtracted } from "@/services/jobService";

const describeJobFilters = (filters: JobFilters): FilterChip<JobFilters>[] => {
  const chips: FilterChip<JobFilters>[] = describeFilters(filters);
  if (filters.jobType !== "any") {
    chips.push({
      label: getStatusLabel("jobType", filters.jobType),
      icon: Briefcase,
      without: { jobType: "any" },
    });
  }
  if (filters.remoteOnly) chips.push({ label: "Remote Only", icon: Globe, without: { remoteOnly: false } });
  return chips;
};

const loadJobs = async (request: SearchRequest<JobFilters>) => {
  if (request.kind === "ai") {
    const { data } = await jobService.aiSearchJobs(request.prompt);
    return { jobs: data.jobs ?? [], extracted: data.extracted, relaxed: data.relaxed, pagination: undefined };
  }
  if (request.kind === "job") throw new Error("Jobs can't be matched to a job");
  const { filters, page } = request;
  const { data } = await jobService.searchJobs({
    ...toSearchParams(filters),
    job_type: filters.jobType === "any" ? undefined : filters.jobType,
    remote_work_allowed: filters.remoteOnly || undefined,
    page,
    limit: DEFAULT_PAGE_SIZE,
  });
  return { jobs: data.jobs ?? [], extracted: undefined, pagination: data.pagination };
};

/** What the AI understood from the sentence. */
const SearchedFor = ({ extracted, relaxed }: { extracted: AiJobSearchExtracted; relaxed?: boolean }) => (
  <div className="flex flex-wrap items-center gap-1.5 pt-1">
    <span className="text-xs font-medium text-muted-foreground">Searched for:</span>
    {extracted.keywords.map((keyword) => (
      <Badge key={keyword} variant="outline">
        {keyword}
      </Badge>
    ))}
    {relaxed && (
      <span className="ml-1 text-xs text-amber-600">No job fits all of it, so these match some of the words.</span>
    )}
    {extracted.ai_problem && (
      <span className="ml-1 text-xs text-amber-600">{extracted.ai_problem}. Only the words were matched.</span>
    )}
  </div>
);

const SearchJobs = () => {
  const search = useSearchPage({
    key: "job-search",
    noFilters: NO_JOB_FILTERS,
    load: loadJobs,
    failureMessage: "Couldn't search jobs",
  });
  const { filters, setFilters, request, results, searching } = search;
  const jobs = results?.jobs ?? [];
  const isAi = request?.kind === "ai";
  const applied = request?.kind === "filters" ? describeJobFilters(request.filters) : [];

  const getTitle = () => {
    if (searching) return isAi ? "AI is analyzing jobs..." : "Searching...";
    if (!request || !results) return "Job results";
    if (request.kind === "ai") return `AI matches for "${request.prompt}"`;
    const total = results.pagination?.totalItems ?? jobs.length;
    return applied.length > 0
      ? `${formatCount(total, "job")} matching your filters`
      : `${formatCount(total, "job")} right now`;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Search Jobs"
        description="Find open roles, and your own jobs in any status, with smart filters or a plain-English AI search"
      />

      <SearchPanel
        openSections={search.openSections}
        onOpenSectionsChange={search.setOpenSections}
        aiSection={
          <AiSearchBox
            label="Describe the job you're looking for in plain English"
            placeholder="Remote React developer role at a fintech startup, 5+ years..."
            hint="AI takes the role, location and requirements from your sentence and searches the way the filters below do."
            searching={searching && isAi}
            onSearch={search.searchAi}
          >
            {results?.extracted && <SearchedFor extracted={results.extracted} relaxed={results.relaxed} />}
          </AiSearchBox>
        }
        filters={filters}
        onFiltersChange={setFilters}
        chips={describeJobFilters(filters)}
        keywordsPlaceholder="Title, skill, company, job ID..."
        salaryLabel="Salary ($)"
        searching={searching && !isAi}
        onSearch={search.searchFilters}
        onClear={search.clear}
      >
        <Field label="Job Type">
          <OptionSelect
            icon={Briefcase}
            value={filters.jobType}
            onChange={(jobType) => setFilters({ ...filters, jobType })}
            options={[{ value: "any", label: "Any Type" }, ...statusOptions("jobType")]}
          />
        </Field>
        <CheckField
          label="Remote Only"
          checked={filters.remoteOnly}
          onChange={(remoteOnly) => setFilters({ ...filters, remoteOnly })}
          className="flex items-end pb-3"
        />
      </SearchPanel>

      <SearchResults
        icon={Briefcase}
        title={getTitle()}
        kind={request?.kind ?? null}
        loading={searching}
        error={search.error}
        onRetry={search.retry}
        found={jobs.length}
        start={{
          title: "Search for jobs",
          description: "Describe the role you want in AI Search, or use the filters for precise criteria.",
        }}
        nothing={{ title: "No jobs found", description: "There are no jobs to show right now." }}
        hasFilters={applied.length > 0}
        onClearFilters={search.clear}
        onOpenFilters={search.openFilters}
        pagination={results?.pagination}
        onPageChange={search.goToPage}
      >
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {jobs.map((job) => (
            <JobResultCard key={job.id} job={job} />
          ))}
        </div>
      </SearchResults>
    </div>
  );
};

export default SearchJobs;
