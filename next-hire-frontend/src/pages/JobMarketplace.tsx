import { IconButton } from "@/components/shared/IconButton";
import { publicDescription } from "@/lib/jobDescription";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { JOB_TYPE_OPTIONS, REMOTE_OPTIONS } from "@/lib/status";
import { FilterBar, ALL } from "@/components/shared/FilterBar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useState, useEffect } from "react";
import { ListPagination } from "@/components/ui/list-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Briefcase, MapPin, Clock, DollarSign, Building2, Users, Heart, FileUser, Calendar, Send } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useJobs } from "@/hooks/useJobs";
import type { JobSearchFilters } from "@/services/jobService";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import {
  formatCount,
  formatCurrency,
  formatDay,
  formatTimeAgo,
  formatSalaryRange,
  formatExperienceRange,
} from "@/lib/format";

const DEFAULT_FILTERS = { search: "", location: "", type: ALL, experience: ALL, salary: ALL, remote: ALL };

const EXPERIENCE_YEARS: Record<string, { experience_min: number; experience_max?: number }> = {
  entry: { experience_min: 0, experience_max: 2 },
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

const toQuery = (filters: typeof DEFAULT_FILTERS): JobSearchFilters => ({
  page: 1,
  limit: 20,
  status: "active",
  search: filters.search || undefined,
  location: filters.location || undefined,
  job_type: filters.type === ALL ? undefined : (filters.type as JobSearchFilters["job_type"]),
  ...EXPERIENCE_YEARS[filters.experience],
  salary_min: filters.salary === ALL ? undefined : Number(filters.salary),
  remote_work_allowed: filters.remote === ALL ? undefined : true,
});

export default function JobMarketplace() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { jobs, loading, error, pagination, filters, searchJobs, refresh } = useJobs();

  const { filters: chosen, setFilters, clearFilters } = useUrlFilters(DEFAULT_FILTERS);
  const [savedJobs, setSavedJobs] = useState<Set<string>>(new Set());

  const handleApplyToJob = (jobId: string) => {
    if (!user || user.role !== "candidate") {
      toast.error("Sign in as a candidate to apply");
      navigate("/auth/login");
      return;
    }
    // Navigate to the job application page
    navigate(`/job/${jobId}/apply`);
  };

  const handleSaveJob = (jobId: string) => {
    const newSavedJobs = new Set(savedJobs);
    if (newSavedJobs.has(jobId)) {
      newSavedJobs.delete(jobId);
      toast.success("Job removed from saved jobs");
    } else {
      newSavedJobs.add(jobId);
      toast.success("Job saved");
    }
    setSavedJobs(newSavedJobs);
  };

  useEffect(() => {
    searchJobs(toQuery(chosen));
  }, [chosen, searchJobs]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="Job Marketplace"
        description="Discover your next career opportunity"
        actions={
          <>
            <Button variant="outline" onClick={() => navigate("/dashboard/my-submissions")}>
              <FileUser />
              My Applications
            </Button>
            <RefreshButton loading={loading} onClick={refresh} />
          </>
        }
      />

      <FilterBar
        search={{
          value: chosen.search,
          onChange: (search) => setFilters({ search }),
          placeholder: "Search by job title or keyword...",
        }}
        filters={[
          {
            type: "text",
            label: "Location",
            icon: MapPin,
            value: chosen.location,
            onChange: (location) => setFilters({ location }),
          },
          {
            label: "Job Type",
            allLabel: "All Job Types",
            value: chosen.type,
            onChange: (type) => setFilters({ type }),
            options: JOB_TYPE_OPTIONS,
          },
          {
            label: "Experience",
            allLabel: "Any Experience",
            value: chosen.experience,
            onChange: (experience) => setFilters({ experience }),
            options: EXPERIENCE_OPTIONS,
          },
          {
            label: "Salary",
            allLabel: "Any Salary",
            value: chosen.salary,
            onChange: (salary) => setFilters({ salary }),
            options: SALARY_OPTIONS,
          },
          {
            label: "Workplace",
            allLabel: "Any Workplace",
            value: chosen.remote,
            onChange: (remote) => setFilters({ remote }),
            options: REMOTE_OPTIONS,
          },
        ]}
        onClear={clearFilters}
      />

      {/* Results */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Job Results ({pagination.totalItems})</span>
            <div className="flex items-center space-x-2">
              <Select defaultValue="relevance">
                <SelectTrigger className="w-40" aria-label="Sort By">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="relevance">Most Relevant</SelectItem>
                  <SelectItem value="date">Most Recent</SelectItem>
                  <SelectItem value="salary">Highest Salary</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="animate-pulse">
                  <div className="h-32 bg-gray-200 rounded-lg"></div>
                </div>
              ))}
            </div>
          ) : error ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : jobs.length === 0 ? (
            <EmptyState icon={Briefcase} title="No jobs found" description="Try adjusting your search criteria" />
          ) : (
            <div className="space-y-4">
              {jobs.map((job) => (
                <div key={job.id} className="border rounded-lg p-6 hover:shadow-md transition-shadow">
                  <div className="flex flex-col gap-4 sm:flex-row sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex flex-wrap items-center gap-3">
                        <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                          <Building2 className="size-6 text-blue-600" />
                        </div>
                        <div>
                          <h3
                            className="text-base font-semibold text-foreground hover:text-blue-600 cursor-pointer"
                            onClick={() => navigate(`/job/${job.id}`)}
                          >
                            {job.title}
                          </h3>
                          <p className="text-sm text-muted-foreground">{job.company_name}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {job.priority === "high" && (
                            <StatusBadge kind="priority" value={"high"}>
                              High Priority
                            </StatusBadge>
                          )}
                          {job.remote_work_allowed && <Badge variant="outline">Remote</Badge>}
                          {job.vendor_eligible && <Badge variant="outline">Vendor Eligible</Badge>}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm text-muted-foreground mb-4">
                        <div className="flex items-center space-x-2">
                          <MapPin className="size-4" />
                          <span>{job.location}</span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <DollarSign className="size-4" />
                          <span>{formatSalaryRange(job.salary_min, job.salary_max, job.salary_currency)}</span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Briefcase className="size-4" />
                          <span>
                            {formatExperienceRange(job.experience_min, job.experience_max) || "Any experience"}
                          </span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Clock className="size-4" />
                          <span>Posted {formatTimeAgo(job.created_at)}</span>
                        </div>
                      </div>

                      <p className="text-sm text-foreground/80 mb-4 line-clamp-2">{publicDescription(job)}</p>

                      {job.required_skills && job.required_skills.length > 0 && (
                        <div className="mb-4">
                          <p className="text-sm font-medium text-foreground/80 mb-2">Required Skills:</p>
                          <div className="flex flex-wrap gap-1">
                            {job.required_skills.slice(0, 6).map((skill, index) => (
                              <Badge key={index} variant="secondary">
                                {skill}
                              </Badge>
                            ))}
                            {job.required_skills.length > 6 && (
                              <Badge variant="secondary">+{job.required_skills.length - 6} more</Badge>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-4 text-sm text-muted-foreground">
                          <div className="flex items-center space-x-1">
                            <Users className="size-4" />
                            <span>{formatCount(job.submission_count ?? 0, "applicant")}</span>
                          </div>
                          {job.application_deadline && (
                            <div className="flex items-center space-x-1">
                              <Calendar className="size-4" />
                              <span>Deadline: {formatDay(job.application_deadline)}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:flex-col sm:items-end">
                      <IconButton
                        label={savedJobs.has(job.id) ? "Remove from saved jobs" : "Save job"}
                        icon={Heart}
                        onClick={() => handleSaveJob(job.id)}
                        variant="outline"
                        size="icon"
                        className={savedJobs.has(job.id) ? "text-red-600 border-red-200" : ""}
                        iconClassName={savedJobs.has(job.id) ? "fill-current" : ""}
                      />

                      <Button onClick={() => handleApplyToJob(job.id)} size="sm">
                        <Send />
                        Apply Now
                      </Button>
                    </div>
                  </div>
                </div>
              ))}

              {/* Pagination */}
              {pagination.totalPages > 1 && (
                <ListPagination
                  page={pagination.currentPage}
                  pageSize={pagination.itemsPerPage}
                  totalItems={pagination.totalItems}
                  onPageChange={(page) => searchJobs({ ...filters, page })}
                />
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
