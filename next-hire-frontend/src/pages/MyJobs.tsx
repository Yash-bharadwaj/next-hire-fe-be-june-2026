import { IconLine } from "@/components/shared/Facts";
import { ErrorState, EmptyState, AccessDenied } from "@/components/shared/States";
import { formatDateTime, formatSalaryRange } from "@/lib/format";
import { statusOptions } from "@/lib/status";
import { FilterBar, ALL } from "@/components/shared/FilterBar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { StatCardGrid } from "@/components/shared/StatCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useEffect } from "react";
import { ListPagination } from "@/components/ui/list-pagination";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Briefcase,
  MapPin,
  Clock,
  DollarSign,
  Eye,
  Building2,
  TrendingUp,
  XCircle,
  Award,
  FileText,
} from "lucide-react";
import { useSubmissions, useSubmissionManagement } from "@/hooks/useSubmissions";
import { submissionService, SubmissionStatus } from "@/services/submissionService";
import { useConfirm } from "@/hooks/use-confirm";
import { CardListSkeleton } from "@/components/Skeletons";

const DEFAULT_FILTERS = { search: "", status: ALL };

const toQuery = (filters: typeof DEFAULT_FILTERS) => ({
  search: filters.search.trim() || undefined,
  status: filters.status === ALL ? undefined : (filters.status as SubmissionStatus),
});

export default function MyJobs() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { filters: chosen, setFilters, clearFilters } = useUrlFilters(DEFAULT_FILTERS);

  // Use submissions hook
  const { submissions, loading, error, pagination, filters, searchSubmissions, refresh } = useSubmissions(
    toQuery(chosen),
  );
  const { withdrawApplication, loading: withdrawing } = useSubmissionManagement();

  useEffect(() => {
    searchSubmissions(toQuery(chosen));
  }, [chosen, searchSubmissions]);

  const handleWithdraw = async (submissionId: string) => {
    if (
      await confirm({
        title: "Withdraw this application?",
        description: "You won't be able to undo this action.",
        confirmText: "Withdraw",
        variant: "destructive",
      })
    ) {
      const success = await withdrawApplication(submissionId);
      if (success) {
        // Refresh the submissions list
        refresh();
      }
    }
  };

  const total = submissions.length;
  const countWith = (...statuses: SubmissionStatus[]) =>
    submissions.filter(({ status }) => statuses.includes(status)).length;
  const offers = countWith("offered", "hired");
  const closed = countWith("rejected");

  if (user?.role !== "candidate") {
    return (
      <div className="space-y-6">
        <Card>
          <CardContent className="p-0">
            <AccessDenied message="This page is only available for candidates." />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader title="My Applications" description="Track your job applications and their status" />

      {/* Stats Cards */}
      <StatCardGrid
        cards={[
          { title: "Total Applications", value: total, icon: FileText, tone: "blue" },
          {
            title: "In Progress",
            value: total - offers - closed,
            icon: Clock,
            tone: "amber",
          },
          { title: "Offers", value: offers, icon: Award, tone: "green" },
          {
            title: "Success Rate",
            value: `${total > 0 ? Math.round((offers / total) * 100) : 0}%`,
            icon: TrendingUp,
            tone: "purple",
          },
        ]}
      />

      {/* Filters */}
      <FilterBar
        search={{
          value: chosen.search,
          onChange: (search) => setFilters({ search }),
          placeholder: "Search by job title or company...",
        }}
        filters={[
          {
            label: "Status",
            allLabel: "All Statuses",
            value: chosen.status,
            onChange: (status) => setFilters({ status }),
            options: statusOptions("submission"),
          },
        ]}
        onClear={clearFilters}
      />

      {/* Applications List */}
      <div className="space-y-4">
        {loading && submissions.length === 0 ? (
          <CardListSkeleton label="Loading applications" />
        ) : submissions.length === 0 ? (
          <Card>
            <CardContent className="p-0">
              {error ? (
                <ErrorState message={error} onRetry={refresh} />
              ) : (
                <EmptyState
                  icon={Briefcase}
                  title="No applications found"
                  description={
                    submissions.length === 0
                      ? "You haven't applied to any jobs yet. Start exploring opportunities!"
                      : "No applications match your current filters."
                  }
                  action={<Button onClick={() => navigate("/jobs")}>Browse Jobs</Button>}
                />
              )}
            </CardContent>
          </Card>
        ) : (
          <>
            {submissions.map((submission) => (
              <Card key={submission.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h2 className="text-base font-semibold text-foreground">
                          {submission.job?.title || "Unknown Job"}
                        </h2>
                        <StatusBadge kind="submission" value={submission.status} />
                      </div>

                      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <Building2 className="size-4" />
                          <span>{submission.job?.company_name || "Unknown Company"}</span>
                        </div>
                        <IconLine icon={MapPin}>{submission.job?.location}</IconLine>
                        <div className="flex items-center gap-1">
                          <DollarSign className="size-4" />
                          <span>
                            {formatSalaryRange(
                              submission.job?.salary_min,
                              submission.job?.salary_max,
                              submission.job?.salary_currency,
                            )}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground mb-4">
                        <span>Applied: {formatDateTime(submission.submitted_at)}</span>
                        {submission.reviewed_at && <span>Last updated: {formatDateTime(submission.reviewed_at)}</span>}
                      </div>

                      {/* Progress Bar */}
                      <div className="mb-4">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm font-medium text-foreground/80">Application Progress</span>
                          <span className="text-sm text-muted-foreground">
                            {submissionService.getSubmissionProgress(submission.status)}%
                          </span>
                        </div>
                        <Progress
                          value={submissionService.getSubmissionProgress(submission.status)}
                          className="h-2"
                          aria-label="Application progress"
                        />
                      </div>

                      {submission.cover_letter && (
                        <div className="mb-4">
                          <p className="text-sm text-muted-foreground line-clamp-2">
                            <strong>Cover Letter:</strong> {submission.cover_letter}
                          </p>
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => navigate(`/job/${submission.job_id}`)}>
                          <Eye />
                          View Job
                        </Button>

                        {submissionService.canWithdraw(submission.status) && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleWithdraw(submission.id)}
                            loading={withdrawing}
                            className="text-red-600 hover:text-red-700"
                          >
                            <XCircle />
                            Withdraw
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}

            {pagination.totalPages > 1 && (
              <ListPagination
                page={pagination.currentPage}
                pageSize={pagination.itemsPerPage}
                totalItems={pagination.totalItems}
                onPageChange={(page) => searchSubmissions({ ...filters, page })}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
