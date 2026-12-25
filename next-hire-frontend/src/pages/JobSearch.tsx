import { signInUrl } from "@/lib/signIn";
import { useAuth } from "@/contexts/AuthContext";
import { AddSkillsFirst } from "@/components/jobs/AddSkillsFirst";
import { Briefcase, MapPin } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { OpenJobCard } from "@/components/jobs/OpenJobCard";
import { CardListSkeleton, Loaded } from "@/components/Skeletons";
import { ALL, FilterBar, FilterSelect } from "@/components/shared/FilterBar";
import { PageHeader } from "@/components/shared/PageHeader";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { ListPagination } from "@/components/ui/list-pagination";
import { useAccess } from "@/hooks/useAccess";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { OPEN_JOBS_KEY, useSaveJob } from "@/hooks/useSaveJob";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { formatCount, formatCurrency } from "@/lib/format";
import { JOB_TYPE_OPTIONS, REMOTE_OPTIONS } from "@/lib/status";
import { DEFAULT_PAGE_SIZE } from "@/lib/constants";
import { jobService, type CandidateJobFilters, type JobSearchFilters } from "@/services/jobService";

const DEFAULT_FILTERS = {
  search: "",
  location: "",
  type: ALL,
  experience: ALL,
  salary: ALL,
  remote: ALL,
  show: ALL,
  sort: "newest",
  page: "1",
};

const EXPERIENCE_YEARS: Record<string, Pick<JobSearchFilters, "experience_min" | "experience_max">> = {
  entry: { experience_max: 2 },
  mid: { experience_min: 3, experience_max: 6 },
  senior: { experience_min: 7 },
};

const EXPERIENCE_OPTIONS = [
  { value: "entry", label: "Entry (0-2 Years)" },
  { value: "mid", label: "Mid (3-6 Years)" },
  { value: "senior", label: "Senior (7+ Years)" },
];

const SALARY_OPTIONS = [50000, 75000, 100000, 125000, 150000, 200000].map((amount) => ({
  value: String(amount),
  label: `From ${formatCurrency(amount)}`,
}));

const SHOW_OPTIONS = [
  { value: "saved", label: "Saved Jobs" },
  { value: "for-me", label: "Match My Skills" },
];

const SORTS: Record<string, { label: string } & Pick<JobSearchFilters, "sort_by" | "sort_order">> = {
  newest: { label: "Newest First", sort_by: "created_at", sort_order: "DESC" },
  salary: { label: "Highest Salary", sort_by: "salary", sort_order: "DESC" },
  deadline: { label: "Closing Soon", sort_by: "application_deadline", sort_order: "ASC" },
};
const SORT_OPTIONS = Object.entries(SORTS).map(([value, { label }]) => ({ value, label }));

const toQuery = (filters: typeof DEFAULT_FILTERS): JobSearchFilters => {
  const { sort_by, sort_order } = SORTS[filters.sort] ?? SORTS.newest;
  return {
    page: Number(filters.page) || 1,
    limit: DEFAULT_PAGE_SIZE,
    search: filters.search || undefined,
    location: filters.location || undefined,
    job_type: filters.type === ALL ? undefined : (filters.type as JobSearchFilters["job_type"]),
    ...EXPERIENCE_YEARS[filters.experience],
    salary_min: filters.salary === ALL ? undefined : Number(filters.salary),
    remote_work_allowed: filters.remote === ALL ? undefined : true,
    sort_by,
    sort_order,
  };
};

/** Every open job, for candidates and for visitors who aren't signed in. */
export default function JobSearch() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { may } = useAccess();
  const isCandidate = may("job.browseAsCandidate");
  const saveJob = useSaveJob();
  const { filters: chosen, setFilters, clearFilters } = useUrlFilters(DEFAULT_FILTERS);
  // Any change but moving to another page starts from the first page again.
  const change = (changes: Partial<typeof DEFAULT_FILTERS>) => setFilters({ page: "1", ...changes });

  const { data, loading, error, pagination, refresh } = usePagedQuery({
    key: [...OPEN_JOBS_KEY, isCandidate],
    filters: { ...toQuery(chosen), saved: chosen.show === "saved", for_me: chosen.show === "for-me" },
    load: ({ saved, for_me, ...filters }: CandidateJobFilters) =>
      isCandidate
        ? jobService.browseJobs({ ...filters, saved: saved || undefined, for_me: for_me || undefined })
        : jobService.searchJobs(filters),
    failureMessage: "Couldn't load jobs",
  });
  const needsSkills = Boolean(data && "needs_skills" in data && data.needs_skills);
  const jobs = data?.jobs ?? [];

  const renderJobs = () => {
    if (loading && jobs.length === 0) return <CardListSkeleton label="Loading jobs" />;
    if (error) return <ErrorState message={error} onRetry={refresh} />;
    if (needsSkills) return <AddSkillsFirst />;
    if (jobs.length === 0) {
      return chosen.show === "saved" ? (
        <EmptyState icon={Briefcase} title="No saved jobs" description="Tap the heart on a job to keep it here." />
      ) : (
        <EmptyState
          icon={Briefcase}
          title="No jobs found"
          description="Try other words, or fewer filters."
          action={
            <Button variant="outline" onClick={clearFilters}>
              Clear Filters
            </Button>
          }
        />
      );
    }
    return (
      <div className="space-y-3">
        {jobs.map((job) => (
          <OpenJobCard
            key={job.id}
            job={job}
            canApply={!user || isCandidate}
            onSave={isCandidate ? (saved) => saveJob(job, saved) : undefined}
          />
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Find Jobs"
        description="Open jobs you can apply for"
        actions={
          <>
            <RefreshButton loading={loading} onClick={refresh} />
            {isCandidate ? (
              <Button variant="outline" onClick={() => navigate("/dashboard/my-submissions")}>
                My Applications
              </Button>
            ) : (
              !user && (
                <Button onClick={() => navigate(signInUrl(window.location.pathname + window.location.search))}>
                  Sign In
                </Button>
              )
            )}
          </>
        }
      />
      <FilterBar
        search={{
          value: chosen.search,
          onChange: (search) => change({ search }),
          placeholder: "Job title, company or keyword...",
        }}
        filters={[
          {
            type: "text",
            label: "Location",
            icon: MapPin,
            value: chosen.location,
            onChange: (location) => change({ location }),
          },
          ...(isCandidate
            ? [
                {
                  label: "Show",
                  allLabel: "All Jobs",
                  value: chosen.show,
                  onChange: (show: string) => change({ show }),
                  options: SHOW_OPTIONS,
                },
              ]
            : []),
          {
            label: "Job Type",
            allLabel: "All Job Types",
            value: chosen.type,
            onChange: (type) => change({ type }),
            options: JOB_TYPE_OPTIONS,
          },
          {
            label: "Experience",
            allLabel: "Any Experience",
            value: chosen.experience,
            onChange: (experience) => change({ experience }),
            options: EXPERIENCE_OPTIONS,
          },
          {
            label: "Salary",
            allLabel: "Any Salary",
            value: chosen.salary,
            onChange: (salary) => change({ salary }),
            options: SALARY_OPTIONS,
          },
          {
            label: "Workplace",
            allLabel: "Any Workplace",
            value: chosen.remote,
            onChange: (remote) => change({ remote }),
            options: REMOTE_OPTIONS,
          },
        ]}
        onClear={clearFilters}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">
          <Loaded when={!loading || pagination.totalItems > 0}>{formatCount(pagination.totalItems, "job")}</Loaded>
        </h2>
        <FilterSelect
          label="Sort By"
          value={chosen.sort}
          onChange={(sort) => change({ sort })}
          options={SORT_OPTIONS}
        />
      </div>
      {renderJobs()}
      {pagination.totalPages > 1 && (
        <ListPagination
          page={pagination.currentPage}
          pageSize={pagination.itemsPerPage}
          totalItems={pagination.totalItems}
          onPageChange={(page) => setFilters({ page: String(page) })}
        />
      )}
    </div>
  );
}
