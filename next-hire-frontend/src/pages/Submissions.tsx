import { Allowed } from "@/components/shared/Allowed";
import { useAccess } from "@/hooks/useAccess";
import { isAllowed } from "@/lib/access";
import { CardListSkeleton, Loaded } from "@/components/Skeletons";
import { formatCount } from "@/lib/format";
import { useQuery } from "@tanstack/react-query";
import { MySubmissionCard } from "@/components/submission/MySubmissionCard";
import { NewSubmissionDialog } from "@/components/submission/NewSubmissionDialog";
import { SubmissionTimelineDialog } from "@/components/submission/SubmissionDialogs";
import { SubmissionsByJob } from "@/components/submission/SubmissionsByJob";
import { getCandidateName } from "@/components/submission/submissionView";
import { useSubmissionManagement } from "@/hooks/useSubmissions";
import { ExportMenu } from "@/components/shared/ExportMenu";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { FilterBar, ALL } from "@/components/shared/FilterBar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { StatCardGrid } from "@/components/shared/StatCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Plus,
  Briefcase,
  Clock,
  FileText,
  Bot,
  Send,
  RefreshCw,
  Trash2,
  ListChecks,
  CalendarCheck,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useServerTable } from "@/hooks/useServerTable";
import { useAuth } from "@/contexts/AuthContext";
import { submissionService, type Submission } from "@/services/submissionService";
import { recruiterService } from "@/services/recruiterService";
import { FINISHED_STATUSES, getStatusLabel, statusOptions } from "@/lib/status";
import { MAX_PAGE_SIZE } from "@/lib/constants";
import { SoonMenuItem } from "@/components/SoonMenuItem";
import { ListPagination } from "@/components/ui/list-pagination";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { useConfirm } from "@/hooks/use-confirm";

// Recruiters see everything on their jobs, others only what they sent in.
const LIST_ENDPOINTS: Record<string, string> = {
  recruiter: "/submissions",
  candidate: "/submissions/candidate/my-applications",
  vendor: "/submissions/vendor/my-submissions",
};

/** Not a status of its own: everything nobody has looked at yet. */
const AWAITING_REVIEW = "awaiting_review";
/** From the first interview that is planned until the last one took place. */
const IN_INTERVIEWS = ["interview_scheduled", "interviewed"];

const DEFAULT_FILTERS = { search: "", status: ALL, job: ALL, company: ALL };

const Submissions = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { may } = useAccess();
  const confirm = useConfirm();

  const { filters, setFilters, clearFilters, isFiltered } = useUrlFilters(DEFAULT_FILTERS);
  const isRecruiter = may("submission.list");
  const isCandidate = may("submission.listOwn");
  const chosen = (value: string) => (value === ALL ? undefined : value);

  const company = isRecruiter ? chosen(filters.company) : undefined;

  const {
    rows: submissions,
    totalItems,
    extra,
    loading,
    error,
    refresh: refreshList,
    fetchAll,
    server,
  } = useServerTable<Submission, { statusCountsByJob: Record<string, Record<string, number>> }>({
    endpoint: LIST_ENDPOINTS[user?.role ?? "candidate"],
    rowsKey: "submissions",
    params: {
      search: filters.search || undefined,
      status: filters.status === AWAITING_REVIEW ? undefined : chosen(filters.status),
      awaiting_review: filters.status === AWAITING_REVIEW ? "true" : undefined,
      job_id: isRecruiter ? chosen(filters.job) : undefined,
      company_name: company,
    },
  });
  const { query, setQuery } = server;

  const {
    data: stats,
    isLoading: statsLoading,
    refetch: refetchStats,
  } = useQuery({
    queryKey: ["submission-stats", user?.role, company],
    queryFn: () => submissionService.getSubmissionStats(company),
  });

  const refresh = () => {
    refreshList();
    refetchStats();
  };

  const [timelineOf, setTimelineOf] = useState<Submission | null>(null);
  // The job a new submission starts with; null while the dialog is closed.
  const [newSubmissionJobId, setNewSubmissionJobId] = useState<string | null>(null);
  const { withdrawApplication } = useSubmissionManagement();

  // The options of the job filter and of the Create Submission dialog.
  const { data: recruiterJobs, isLoading: jobsLoading } = useQuery({
    queryKey: ["jobs", "options"],
    queryFn: async () => (await recruiterService.getJobs({ limit: MAX_PAGE_SIZE })).data.jobs,
    enabled: isRecruiter,
  });

  // The cards count everything the person can see, not just this page. A dash
  // means the totals aren't known yet.
  const countStatuses = (matches: (status: string) => boolean) =>
    stats
      ? Object.entries(stats.byStatus)
          .filter(([status]) => matches(status))
          .reduce((sum, [, count]) => sum + (count ?? 0), 0)
          .toString()
      : "—";

  const navigationCards = [
    {
      title: isCandidate ? "Total Applications" : "Total Submissions",
      value: countStatuses(() => true),
      icon: FileText,
      tone: "blue" as const,
    },
    {
      title: "Jobs",
      value: stats?.jobCount.toString() ?? "—",
      icon: Briefcase,
      tone: "green" as const,
    },
    {
      title: "In Progress",
      value: countStatuses((status) => !FINISHED_STATUSES.includes(status)),
      icon: Clock,
      tone: "amber" as const,
    },
    {
      title: "In Interviews",
      value: countStatuses((status) => IN_INTERVIEWS.includes(status)),
      icon: CalendarCheck,
      tone: "purple" as const,
    },
  ];

  const exportColumns = [
    { header: "Submission ID", accessor: (s: Submission) => s.id },
    { header: "Job", accessor: (s: Submission) => s.job?.title || "" },
    {
      header: "Candidate",
      accessor: (s: Submission) => getCandidateName(s),
    },
    { header: "Status", accessor: (s: Submission) => getStatusLabel("submission", s.status) },
    { header: "Submitted At", accessor: (s: Submission) => s.submitted_at || "" },
  ];

  const handleWithdraw = async (submission: Submission) => {
    const confirmed = await confirm({
      title: "Withdraw this application?",
      description: "You won't be able to undo this action.",
      confirmText: "Withdraw",
      variant: "destructive",
    });
    if (confirmed && (await withdrawApplication(submission.id))) refresh();
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title={isRecruiter ? "Submissions" : isCandidate ? "My Applications" : "My Submissions"}
        description={
          isRecruiter
            ? "Manage applications for your job postings"
            : isCandidate
              ? "Track your job applications"
              : "Track your candidate submissions"
        }
        actions={
          <>
            <RefreshButton onClick={refresh} loading={loading} />
            {isRecruiter && (
              <>
                <ExportMenu name="Submissions" fileName="submissions" columns={exportColumns} fetchRows={fetchAll} />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <ActionsMenuTrigger />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <SoonMenuItem icon={Plus} label="Add Task" />
                    <SoonMenuItem icon={Send} label="Send Follow-up" />
                    <SoonMenuItem icon={RefreshCw} label="Change Status" />
                    <SoonMenuItem icon={Trash2} label="Mark for Deletion" />
                    <SoonMenuItem icon={Bot} label="AI Recruiter" />
                    <SoonMenuItem icon={ListChecks} label="Mass Changes" />
                  </DropdownMenuContent>
                </DropdownMenu>
                <Allowed rule="job.manage">
                  <Button onClick={() => setNewSubmissionJobId("")}>
                    <Plus />
                    Create Submission
                  </Button>
                </Allowed>
              </>
            )}
          </>
        }
      />

      <StatCardGrid loading={statsLoading} cards={navigationCards} />

      <FilterBar
        search={{
          value: filters.search,
          onChange: (search) => setFilters({ search }),
          placeholder: isCandidate ? "Search by job or company..." : "Search by candidate, job or company...",
        }}
        filters={[
          ...(isRecruiter
            ? [
                {
                  label: "Job",
                  allLabel: "All Jobs",
                  value: filters.job,
                  onChange: (job: string) => setFilters({ job }),
                  options: (recruiterJobs ?? []).map((job) => ({ value: job.id, label: job.title })),
                  disabled: jobsLoading,
                },
                {
                  label: "Company",
                  allLabel: "All Companies",
                  value: filters.company,
                  onChange: (company: string) => setFilters({ company }),
                  options: (stats?.companies ?? []).map((name) => ({ value: name, label: name })),
                },
              ]
            : []),
          {
            label: "Status",
            allLabel: "All Statuses",
            value: filters.status,
            onChange: (status) => setFilters({ status }),
            options: [
              ...(isRecruiter ? [{ value: AWAITING_REVIEW, label: "Waiting for Review" }] : []),
              { value: IN_INTERVIEWS.join(), label: "In Interviews" },
              ...statusOptions("submission"),
            ],
          },
        ]}
        onClear={clearFilters}
      ></FilterBar>

      {/* Submissions List */}
      <Card>
        <CardHeader>
          <CardTitle>
            {isRecruiter ? "Applications by Job" : "Applications"} ·{" "}
            <Loaded when={!loading || totalItems > 0} className="w-36">
              {formatCount(totalItems, "application")}
            </Loaded>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading && submissions.length === 0 ? (
            <CardListSkeleton label="Loading applications" cards={3} />
          ) : error ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : submissions.length === 0 ? (
            <EmptyState
              icon={FileText}

              title={isFiltered ? "No submissions match these filters" : "No submissions found"}
              description={
                isFiltered
                  ? "Try a different search or clear a filter."
                  : isCandidate
                    ? "Start applying to jobs to see your applications here"
                    : isRecruiter
                      ? "No candidates have been submitted to your jobs yet."
                      : "Submissions will appear here after you submit candidates to client jobs"
              }

              action={
                isRecruiter && (
                  <Button onClick={() => navigate("/dashboard/jobs")} className="mt-4" variant="outline">
                    <Briefcase />
                    Go to Jobs
                  </Button>
                )
              }
            />
          ) : isRecruiter ? (
            <SubmissionsByJob
              submissions={submissions}
              statusCountsByJob={extra.statusCountsByJob}
              onShowOnlyJob={(job) => setFilters({ job })}
              onAddCandidate={setNewSubmissionJobId}
              onChanged={refresh}
            />
          ) : (
            <div className="space-y-4">
              {submissions.map((submission) => (
                <MySubmissionCard
                  key={submission.id}
                  submission={submission}
                  onShowTimeline={() => setTimelineOf(submission)}
                  onWithdraw={
                    isAllowed(submission, "submission.withdraw") && submissionService.canWithdraw(submission.status)
                      ? () => handleWithdraw(submission)
                      : undefined
                  }
                />
              ))}
            </div>
          )}
          {totalItems > 0 && (
            <ListPagination
              className="mt-4 pt-4 border-t border-border"
              page={query.page}
              pageSize={query.pageSize}
              totalItems={totalItems}
              onPageChange={(page) => setQuery({ page })}
              onPageSizeChange={(pageSize) => setQuery({ pageSize })}
            />
          )}
        </CardContent>
      </Card>

      {newSubmissionJobId !== null && (
        <NewSubmissionDialog
          jobs={recruiterJobs ?? []}
          jobsLoading={jobsLoading}
          defaultJobId={newSubmissionJobId}
          onClose={() => setNewSubmissionJobId(null)}
          onCreated={() => {
            setNewSubmissionJobId(null);
            refresh();
          }}
        />
      )}
      {timelineOf && <SubmissionTimelineDialog submission={timelineOf} onClose={() => setTimelineOf(null)} />}
    </div>
  );
};

export default Submissions;
