import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowUpDown, CheckCircle, SearchX, UserCheck, Users, X } from "lucide-react";
import { toast } from "sonner";
import { CandidatePreviewDialog, CandidateResultCard } from "@/components/search/CandidateResultCard";
import { AiSearchBox, SearchPanel } from "@/components/search/SearchPanel";
import { SearchResults } from "@/components/search/SearchResults";
import {
  describeFilters,
  NO_FILTERS,
  toSearchParams,
  type FilterChip,
  type SearchFilters,
  type SearchRequest,
} from "@/components/search/searchFilters";
import { useSearchPage } from "@/components/search/useSearchPage";
import { Banner } from "@/components/shared/Banner";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { DEFAULT_PAGE_SIZE } from "@/lib/constants";
import { formatCount } from "@/lib/format";
import { getStatusLabel, statusOptions } from "@/lib/status";
import {
  candidateSearchService,
  type CandidateProfile,
  type CandidateSearchFilters,
} from "@/services/candidateSearchService";
import { useAccess } from "@/hooks/useAccess";

type SortChoice = "relevant" | "newest" | "experience" | "salary" | "name";

interface CandidateFilters extends SearchFilters {
  availability: CandidateProfile["availability_status"] | "any";
  placement: "any" | "active" | "placed";
  sort: SortChoice;
}

const NO_CANDIDATE_FILTERS: CandidateFilters = {
  ...NO_FILTERS,
  availability: "any",
  placement: "any",
  sort: "relevant",
};

const PLACEMENT_OPTIONS: { value: CandidateFilters["placement"]; label: string }[] = [
  { value: "any", label: "All Candidates" },
  { value: "active", label: "Active Pool Only" },
  { value: "placed", label: "Placed Candidates" },
];

const SORT_OPTIONS: { value: SortChoice; label: string }[] = [
  { value: "relevant", label: "Most Relevant" },
  { value: "newest", label: "Newest Profiles" },
  { value: "experience", label: "Most Experienced" },
  { value: "salary", label: "Highest Expected Salary" },
  { value: "name", label: "Name (A-Z)" },
];

const SORT_PARAMS: Record<SortChoice, Pick<CandidateSearchFilters, "sort_by" | "sort_order">> = {
  relevant: {},
  newest: { sort_by: "created_at", sort_order: "DESC" },
  experience: { sort_by: "experience", sort_order: "DESC" },
  salary: { sort_by: "salary", sort_order: "DESC" },
  name: { sort_by: "name", sort_order: "ASC" },
};

const describeCandidateFilters = (filters: CandidateFilters): FilterChip<CandidateFilters>[] => {
  const chips: FilterChip<CandidateFilters>[] = describeFilters(filters);
  if (filters.availability !== "any") {
    chips.push({
      label: getStatusLabel("availability", filters.availability),
      icon: UserCheck,
      without: { availability: "any" },
    });
  }
  if (filters.placement !== "any") {
    chips.push({
      label: PLACEMENT_OPTIONS.find((option) => option.value === filters.placement)!.label,
      icon: CheckCircle,
      without: { placement: "any" },
    });
  }
  return chips;
};

const loadCandidates = async (request: SearchRequest<CandidateFilters>) => {
  if (request.kind === "filters") {
    const { filters, page } = request;
    const { data } = await candidateSearchService.searchCandidates({
      ...toSearchParams(filters),
      ...SORT_PARAMS[filters.sort],
      availability_status: filters.availability === "any" ? undefined : filters.availability,
      stage: filters.placement === "any" ? undefined : filters.placement,
      page,
      limit: DEFAULT_PAGE_SIZE,
    });
    return { candidates: data.candidates, pagination: data.pagination, job: undefined, notice: null };
  }
  const { data } =
    request.kind === "ai"
      ? await candidateSearchService.matchCandidatesByText(request.prompt)
      : await candidateSearchService.matchCandidatesForJob(request.jobId);
  if (data.skipped_count > 0) {
    toast.info(
      `Left out: ${formatCount(data.skipped_count, "candidate")} whose profile is empty or still being prepared`,
    );
  }
  return { candidates: data.candidates, pagination: undefined, job: data.job, notice: data.notice ?? null };
};

const AdvancedSearch = () => {
  const { seesPay } = useAccess();
  const [searchParams, setSearchParams] = useSearchParams();
  // Set when coming from "Find Matching Candidates" on a job.
  const jobId = searchParams.get("jobId");
  const search = useSearchPage({
    key: "candidate-search",
    noFilters: NO_CANDIDATE_FILTERS,
    load: loadCandidates,
    failureMessage: "Couldn't search candidates",
    given: jobId ? { kind: "job", jobId } : null,
  });
  const { filters, setFilters, request, results, searching } = search;
  const [minScore, setMinScore] = useState(0);
  const [previewed, setPreviewed] = useState<CandidateProfile | null>(null);

  const candidates = results?.candidates ?? [];
  const hasScores = candidates.some((candidate) => typeof candidate.matchScore === "number");
  const visible = hasScores ? candidates.filter((candidate) => (candidate.matchScore ?? 0) >= minScore) : candidates;
  const applied = request?.kind === "filters" ? describeCandidateFilters(request.filters) : [];
  const usesAi = request?.kind === "ai" || request?.kind === "job";

  const leaveJob = () => {
    setMinScore(0);
    if (!jobId) return;
    setSearchParams((params) => {
      params.delete("jobId");
      return params;
    });
  };
  const searchFilters = (wanted: CandidateFilters) => {
    leaveJob();
    search.searchFilters(wanted);
  };
  const searchAi = (prompt: string) => {
    leaveJob();
    search.searchAi(prompt);
  };
  const clear = () => {
    leaveJob();
    search.clear();
  };

  const getTitle = () => {
    if (searching) return usesAi ? "AI is analyzing candidates..." : "Searching...";
    if (!request || !results) return "Search Results";
    if (request.kind === "ai") return `AI matches for "${request.prompt}"`;
    if (request.kind === "job") return results.job ? `AI-ranked matches for "${results.job.title}"` : "AI matches";
    const total = formatCount(results.pagination?.totalItems ?? candidates.length, "candidate");
    return applied.length > 0 ? `${total} matching your filters` : `${total} in your talent pool`;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Candidate Search"
        description="Find the right talent with smart filters or a plain-English AI search"
      />

      <SearchPanel
        openSections={search.openSections}
        onOpenSectionsChange={search.setOpenSections}
        aiSection={
          jobId && results?.job ? (
            <div className="flex items-center justify-between gap-3 text-purple-900">
              <span>
                Showing AI-ranked candidates for <strong>{results.job.title}</strong> ({results.job.job_id})
              </span>
              <Button variant="ghost" size="sm" onClick={clear}>
                <X />
                Clear
              </Button>
            </div>
          ) : (
            <AiSearchBox
              label="Describe the ideal candidate in plain English"
              placeholder="Senior React developer, 5+ years, fintech background, open to remote..."
              hint="Searches all your candidates for the best match in meaning, and explains why each result fits."
              searching={searching && usesAi}
              onSearch={searchAi}
            />
          )
        }
        filters={filters}
        onFiltersChange={setFilters}
        chips={describeCandidateFilters(filters)}
        keywordsPlaceholder="Name, skill or bio keywords..."
        skillsHint='Skill names, separated by commas, e.g. "React, Node.js"'
        salaryLabel={seesPay ? "Expected salary ($)" : undefined}
        searching={searching && !usesAi}
        onSearch={searchFilters}
        onClear={clear}
      >
        <Field label="Availability">
          <OptionSelect
            icon={UserCheck}
            value={filters.availability}
            onChange={(availability) => setFilters({ ...filters, availability })}
            options={[{ value: "any", label: "Any Availability" }, ...statusOptions("availability")]}
          />
        </Field>
        <Field label="Placement Status">
          <OptionSelect
            icon={CheckCircle}
            value={filters.placement}
            onChange={(placement) => setFilters({ ...filters, placement })}
            options={PLACEMENT_OPTIONS}
          />
        </Field>
        <Field label="Sort By">
          <OptionSelect
            icon={ArrowUpDown}
            value={filters.sort}
            onChange={(sort) => setFilters({ ...filters, sort })}
            options={SORT_OPTIONS.filter(({ value }) => seesPay || value !== "salary")}
          />
        </Field>
      </SearchPanel>

      {results?.notice && !searching && (
        <Banner title="These candidates were found without AI">
          {results.notice.title}. {results.notice.advice} Until then the results only share words and skills with what
          you asked for.
        </Banner>
      )}

      <SearchResults
        icon={Users}
        title={getTitle()}
        action={
          hasScores && (
            <div className="flex items-center gap-3">
              <span className="whitespace-nowrap text-sm text-muted-foreground">
                Min. match: <span className="font-semibold">{minScore}%</span>
              </span>
              <Slider
                aria-label="Minimum Match Score"
                value={[minScore]}
                onValueChange={([score]) => setMinScore(score)}
                max={100}
                step={5}
                className="w-32"
              />
              {minScore > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setMinScore(0)}>
                  Reset
                </Button>
              )}
            </div>
          )
        }
        kind={request?.kind ?? null}
        loading={searching}
        error={search.error}
        onRetry={search.retry}
        found={candidates.length}
        start={{
          title: "Ready to find great talent?",
          description: "Describe who you need in AI Search, or use the filters for precise criteria.",
        }}
        nothing={{ title: "No candidates found", description: "There are no candidates to show yet." }}
        hasFilters={applied.length > 0}
        onClearFilters={clear}
        onOpenFilters={search.openFilters}
        pagination={results?.pagination}
        onPageChange={search.goToPage}
      >
        {visible.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {visible.map((candidate) => (
              <CandidateResultCard key={candidate.id} candidate={candidate} onView={() => setPreviewed(candidate)} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={SearchX}
            title={`No candidates above ${minScore}% match`}
            description={`${formatCount(candidates.length, "candidate")} found, but none reach the minimum match score.`}
            action={
              <Button variant="outline" onClick={() => setMinScore(0)}>
                Clear Score Filter
              </Button>
            }
          />
        )}
      </SearchResults>

      {previewed && <CandidatePreviewDialog candidate={previewed} onClose={() => setPreviewed(null)} />}
    </div>
  );
};

export default AdvancedSearch;
