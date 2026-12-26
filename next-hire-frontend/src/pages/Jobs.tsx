import { Allowed } from "@/components/shared/Allowed";
import { ALL } from "@/components/shared/FilterBar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { AllowedRowsButton, DeleteSelectedButton } from "@/components/shared/AllowedRowsButton";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { getErrorMessage } from "@/lib/errors";
import { AiImportDialog } from "@/components/shared/AiImportDialog";
import { IconButton } from "@/components/shared/IconButton";
import { ExportMenu } from "@/components/shared/ExportMenu";
import { StatCardGrid } from "@/components/shared/StatCard";
import { NO_OPEN_WORK, OpenWorkChip } from "@/components/team/OpenWorkFilter";
import { PageHeader } from "@/components/shared/PageHeader";
import { getStatusLabel } from "@/lib/status";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { useCallback, useState, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  Pencil,
  Trash2,
  Briefcase,
  Users,
  Clock,
  Moon,
  CheckCircle,
  AlertCircle,
  Sparkles,
  ChevronDown,
  Share2,
  UserCheck,
  Activity,
  Mail,
  Bot,
  Import,
  Lock,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useJobManagement, useJobStats } from "@/hooks/useJobs";
import { useServerTable } from "@/hooks/useServerTable";
import { useAuth } from "@/contexts/AuthContext";
import { isAllowed } from "@/lib/access";
import { jobService, type Job } from "@/services/jobService";
import { recruiterService, type TeamMember } from "@/services/recruiterService";
import { toast } from "sonner";
import { formatDate, formatRecordNumber, formatPersonName, formatPay } from "@/lib/format";
import { type CsvColumn } from "@/utils/csv";
import { BulkUpdateDialog } from "@/components/BulkUpdateDialog";
import { SoonMenuItem } from "@/components/SoonMenuItem";
import { runBulk } from "@/lib/bulk";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { useConfirm } from "@/hooks/use-confirm";
import { RowsSkeleton, TableSkeleton } from "@/components/Skeletons";

// Animated step messages shown while the AI parses a job description.
// Purely presentational - the backend does this in one request, so
// progress is simulated to keep the user informed during the wait.
const JOB_IMPORT_STEPS = [
  "Reading the text...",
  "Working out the requirements...",
  "Picking out skills and qualifications...",
  "Writing the draft job...",
];

/** The three ways to let AI write a draft job. */
const JOB_IMPORTS = {
  file: {
    title: "Create Job from a File",
    description:
      "Upload a job description. AI picks out the details and creates a draft job for you to review and publish.",
    label: "Job Description File",
    placeholder: undefined,
  },
  email: {
    title: "Create Job from an Email",
    description:
      "Paste the email or job request. AI picks out the details and creates a draft job for you to review and publish.",
    label: "Email Content",
    placeholder: "Forward: Hiring request, Senior Backend Engineer...\n\nHi team, we need to hire a...",
  },
  assistant: {
    title: "AI assistant",
    description:
      "Describe the role in your own words. AI fills in the details and creates a draft job for you to review and publish.",
    label: "Role Description",
    placeholder:
      "For example: a senior backend engineer in Austin, contract, $90-110/hr, strong Node.js and Postgres experience",
  },
};

const JOB_STATUS_OPTIONS = [
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "closed", label: "Closed" },
];

const toJobRow = (job: Job) => ({
  id: job.id,
  jobId: job.job_id,
  title: job.title,
  company: job.company_name,
  location: job.location || [job.city, job.state, job.country].filter(Boolean).join(", "),
  type: getStatusLabel("jobType", job.job_type),
  salary: formatPay(job),
  status: job.status,
  deadlinePassed: job.deadline_passed,
  isConfidential: job.is_confidential,
  priority: job.priority,
  assignedTo: formatPersonName(job.assignee) || "Unassigned",
  submissions: job.submission_count || 0,
  createdAt: job.created_at ? formatDate(job.created_at) : "—",
  may: job.may,
  deadline: job.application_deadline ? formatDate(job.application_deadline) : "—",
});

type JobRow = ReturnType<typeof toJobRow>;

const jobPage = (job: { id: string }) => `/dashboard/jobs/${job.id}`;

const DEFAULT_CARD = { status: ALL, priority: ALL, show: ALL, ...NO_OPEN_WORK };

const Jobs = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const confirm = useConfirm();
  const { deleteJob } = useJobManagement();
  const { stats, loading: statsLoading, missing: noStats, refresh: refreshStats } = useJobStats();
  // In the address, so that Home can link to one of the cards.
  const { filters: card, setFilters: setCard, isFiltered: hasCard } = useUrlFilters(DEFAULT_CARD);
  const {
    rows: jobs,
    totalItems,
    loading,
    error,
    isFiltered,
    refresh: refreshList,
    fetchAll,
    server,
  } = useServerTable<Job>({
    endpoint: "/recruiter/jobs",
    rowsKey: "jobs",
    params: {
      status: card.status === ALL ? undefined : card.status,
      priority: card.priority === ALL ? undefined : card.priority,
      quiet: card.show === "quiet" ? "true" : undefined,
      open_work_of: card.open_work_of || undefined,
    },
  });
  const refresh = () => {
    refreshList();
    refreshStats();
  };
  // The jobs that the open "change" dialog applies to.
  const [selectedJobs, setSelectedJobs] = useState<JobRow[]>([]);
  const [bulkEdit, setBulkEdit] = useState<"status" | "assigned_to" | null>(null);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [jobImport, setJobImport] = useState<keyof typeof JOB_IMPORTS | null>(null);

  // AI pay rate estimation prompt (admin/recruiter-editable)
  const [showPayRatePromptDialog, setShowPayRatePromptDialog] = useState(false);
  const [payRatePrompt, setPayRatePrompt] = useState("");
  const [defaultPayRatePrompt, setDefaultPayRatePrompt] = useState("");
  const [loadingPayRatePrompt, setLoadingPayRatePrompt] = useState(false);
  const [savingPayRatePrompt, setSavingPayRatePrompt] = useState(false);

  const openPayRatePromptDialog = async () => {
    setShowPayRatePromptDialog(true);
    setLoadingPayRatePrompt(true);
    try {
      const res = await recruiterService.getPayRatePrompt();
      setPayRatePrompt(res.data.prompt);
      setDefaultPayRatePrompt(res.data.default);
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't load prompt"));
    } finally {
      setLoadingPayRatePrompt(false);
    }
  };

  const handleSavePayRatePrompt = async () => {
    if (!payRatePrompt.trim()) return;
    setSavingPayRatePrompt(true);
    try {
      await recruiterService.updatePayRatePrompt(payRatePrompt.trim());
      toast.success("AI pay rate prompt updated");
      setShowPayRatePromptDialog(false);
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save prompt"));
    } finally {
      setSavingPayRatePrompt(false);
    }
  };

  const activeCardId =
    card.show === "quiet"
      ? "quiet"
      : card.status === "active"
        ? "active"
        : card.status === "paused"
          ? "on-hold"
          : card.priority === "high"
            ? "high-priority"
            : card.open_work_of
              ? undefined
              : "all";

  const showCard = useCallback(
    (chosen: Partial<typeof DEFAULT_CARD>) => setCard({ ...DEFAULT_CARD, ...chosen }),
    [setCard],
  );

  const navigationCards = useMemo(
    () => [
      {
        id: "all",
        title: "All Jobs",
        value: (stats?.myJobs ?? 0).toString(),
        icon: Briefcase,
        tone: "green" as const,
        onClick: () => showCard({}),
      },
      {
        id: "active",
        title: "Active Jobs",
        value: (stats?.activeJobs ?? 0).toString(),
        icon: CheckCircle,
        tone: "emerald" as const,
        onClick: () => showCard({ status: "active" }),
      },
      {
        id: "on-hold",
        title: "On Hold",
        value: (stats?.onHoldJobs ?? 0).toString(),
        icon: Clock,
        tone: "amber" as const,
        onClick: () => showCard({ status: "paused" }),
      },
      {
        id: "quiet",
        title: "Quiet Jobs",
        value: (stats?.quietJobs ?? 0).toString(),
        hint: "No news in 14 days",
        icon: Moon,
        tone: "purple" as const,
        onClick: () => showCard({ show: "quiet" }),
      },
      {
        id: "high-priority",
        title: "High Priority",
        value: (stats?.highPriorityJobs ?? 0).toString(),
        icon: AlertCircle,
        tone: "red" as const,
        onClick: () => showCard({ priority: "high" }),
      },
    ],
    [stats, showCard],
  );

  const handleDeleteJob = async (jobId: string) => {
    if (
      await confirm({
        title: "Delete this job?",
        description: "This action cannot be undone.",
        confirmText: "Delete",
        variant: "destructive",
      })
    ) {
      const success = await deleteJob(jobId);
      if (success) {
        refresh();
      }
    }
  };

  const plural = (count: number) => `${count} job${count === 1 ? "" : "s"}`;

  const openAssignDialog = async (jobs: JobRow[]) => {
    setSelectedJobs(jobs);
    setBulkEdit("assigned_to");
    try {
      setTeamMembers(await recruiterService.getTeamMembers());
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't load your team"));
    }
  };

  const handleBulkUpdate = async (value: string) => {
    const field = bulkEdit!;
    const before = new Map(jobs.map((job) => [job.id, job]));
    const updated = await runBulk(selectedJobs, (job) => recruiterService.updateJob(job.id, { [field]: value }), {
      noun: "job",
      nameOf: ({ title }) => title,
      verb: "updated",
      // Who hands over a job they didn't create can't take it back.
      canUndo: ({ id }) => field === "status" || [before.get(id)?.created_by, value].includes(user?.id),
      undo: async (changed) => {
        await runBulk(changed, (job) => recruiterService.updateJob(job.id, { [field]: before.get(job.id)?.[field] }), {
          noun: "job",
          nameOf: ({ title }) => title,
          verb: "put back",
        });
        refresh();
      },
    });
    if (updated > 0) refresh();
  };

  const handleBulkDelete = async (jobs: JobRow[]) => {
    const confirmed = await confirm({
      title: `Delete ${plural(jobs.length)}?`,
      description: "This action cannot be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!confirmed) return;
    const deleted = await runBulk(jobs, (job) => jobService.deleteJob(job.id), {
      noun: "job",
      nameOf: ({ title }) => title,
      verb: "deleted",
    });
    if (deleted > 0) refresh();
  };

  const handleEditJob = (jobId: string) => {
    navigate(`/dashboard/jobs/${jobId}/edit`);
  };

  const handleFindMatches = (jobId: string) => {
    navigate(`/dashboard/search?jobId=${jobId}`);
  };

  const createDraftJob = async (request: () => ReturnType<typeof jobService.parseJobText>) => {
    try {
      const { job } = (await request()).data;
      toast.success(`Created draft job "${job.title}". Review and publish when ready.`);
      navigate(`/dashboard/jobs/${job.id}/edit`);
      return true;
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't create the job"));
      return false;
    }
  };

  const tableRows = useMemo(() => jobs.map(toJobRow), [jobs]);

  const exportColumns: CsvColumn<JobRow>[] = [
    { header: "Job ID", accessor: (row) => row.jobId },
    { header: "Title", accessor: (row) => row.title },
    { header: "Client", accessor: (row) => row.company },
    { header: "Location", accessor: (row) => row.location },
    { header: "Type", accessor: (row) => row.type },
    { header: "Salary", accessor: (row) => row.salary },
    { header: "Status", accessor: (row) => getStatusLabel("job", row.status) },
    { header: "Priority", accessor: (row) => getStatusLabel("priority", row.priority) },
    { header: "Assigned To", accessor: (row) => row.assignedTo },
    { header: "Submissions", accessor: (row) => row.submissions },
    { header: "Created", accessor: (row) => row.createdAt },
    { header: "Deadline", accessor: (row) => row.deadline },
  ];

  const exportOptions = {
    fetchRows: async () => (await fetchAll()).map(toJobRow),
    columns: exportColumns,
    fileName: "jobs",
    name: "Jobs",
  };

  const columns: DataGridColumn<JobRow>[] = [
    {
      field: "jobId",
      serverField: "job_id",
      filterable: false,
      headerName: "Job ID",
      width: 110,
      format: (row) => formatRecordNumber(row.jobId, row.id),
      link: jobPage,
    },
    {
      field: "title",
      filterable: false,
      headerName: "Title",
      width: 280,
      link: jobPage,
      mark: ({ isConfidential }) =>
        isConfidential && (
          <span title="Confidential" className="shrink-0 text-purple-600">
            <Lock className="size-3.5" aria-label="Confidential" />
          </span>
        ),
    },
    {
      field: "status",
      filterLabel: (value) => getStatusLabel("job", value),
      headerName: "Status",
      width: 120,
      renderCell: (row) =>
        row.status === "active" && row.deadlinePassed ? (
          <span title="Active, but candidates, vendors and visitors no longer find it">
            <ToneBadge tone="orange">Deadline Passed</ToneBadge>
          </span>
        ) : (
          <StatusBadge kind="job" value={row.status} />
        ),
    },
    {
      field: "company",
      serverField: "company_name",
      headerName: "Client",
      width: 170,
    },
    {
      field: "location",
      headerName: "Location",
      width: 160,
    },
    {
      field: "type",
      hidden: true,
      serverField: "job_type",
      filterLabel: (value) => getStatusLabel("jobType", value),
      headerName: "Type",
      width: 120,
    },
    {
      field: "priority",
      filterLabel: (value) => getStatusLabel("priority", value),
      headerName: "Priority",
      width: 110,
      renderCell: (row) => <StatusBadge kind="priority" value={row.priority} />,
    },
    {
      field: "salary",
      filterable: false,
      headerName: "Salary",
      width: 150,
    },
    {
      field: "assignedTo",
      hidden: true,
      serverField: "assigned_to",
      headerName: "Assigned To",
      width: 150,
    },
    {
      field: "submissions",
      filterable: false,
      headerName: "Submissions",
      width: 120,
    },
    {
      field: "deadline",
      hidden: true,
      serverField: "application_deadline",
      filterable: false,
      headerName: "Deadline",
      width: 130,
    },
    {
      field: "createdAt",
      hidden: true,
      serverField: "created_at",
      filterable: false,
      headerName: "Created",
      width: 130,
    },
    {
      field: "actions",
      headerName: "Actions",
      width: 95,
      sortable: false,
      filterable: false,
      sticky: "right",
      renderCell: (row) => (
        <div className="flex items-center gap-1">
          {isAllowed(row, "job.manage") && (
            <IconButton
              label="Find Matching Candidates"
              icon={Sparkles}
              size="icon-xs"
              onClick={() => handleFindMatches(row.id)}
            />
          )}
          {isAllowed(row, "job.manage") && (
            <IconButton label="Edit" icon={Pencil} size="icon-xs" onClick={() => handleEditJob(row.id)} />
          )}
          {isAllowed(row, "job.delete") && (
            <IconButton label="Delete" icon={Trash2} size="icon-xs" danger onClick={() => handleDeleteJob(row.id)} />
          )}
        </div>
      ),
    },
  ];

  const hasFilters = isFiltered || hasCard;

  return (
    <div className="space-y-4">
      {/* Header with title */}
      <PageHeader
        title="Jobs"
        count={totalItems}
        badges={<OpenWorkChip personId={card.open_work_of} onRemove={() => showCard({})} />}
        actions={
          <>
            <RefreshButton onClick={refresh} loading={loading} />
            <ExportMenu {...exportOptions} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ActionsMenuTrigger />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <SoonMenuItem icon={Share2} label="Post to Job Boards" />
                <SoonMenuItem icon={Users} label="Send to Vendors" />
                <SoonMenuItem icon={Mail} label="Send Hotlist email" />
                <SoonMenuItem icon={Bot} label="AI Recruiter" />
                <DropdownMenuItem onClick={openPayRatePromptDialog}>
                  <Sparkles />
                  AI Pay Rate Prompt
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Allowed rule="job.create">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button>
                    <Plus />
                    <span>Create Job</span>
                    <ChevronDown />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => navigate("/dashboard/jobs/new")}>
                    <Pencil />
                    Manual Job
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setJobImport("file")}>
                    <Import />
                    Import From File
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setJobImport("assistant")}>
                    <Bot />
                    AI Assistant
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setJobImport("email")}>
                    <Mail />
                    From Email
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </Allowed>
          </>
        }
      />

      {/* Navigation Cards - updated to match previous UI */}
      <StatCardGrid loading={statsLoading} missing={noStats} cards={navigationCards} activeId={activeCardId} />

      {/* Jobs Table */}
      <Card>
        <CardContent className="p-0">
          {loading && totalItems === 0 && !hasFilters ? (
            <TableSkeleton label="Loading jobs" />
          ) : error ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : totalItems === 0 && !loading && !hasFilters ? (
            <EmptyState
              icon={Briefcase}

              title="No jobs found"
              action={
                <Allowed rule="job.create">
                  <Button onClick={() => navigate("/dashboard/jobs/new")} className="mt-3">
                    Create Job
                  </Button>
                </Allowed>
              }
            />
          ) : (
            <DataGrid
              rows={tableRows}
              columns={columns}
              onRowClick={(row) => navigate(jobPage(row))}
              bulkActions={(jobs) => (
                <>
                  <AllowedRowsButton rows={jobs} rule="job.assign" onClick={openAssignDialog}>
                    <UserCheck />
                    Assign to recruiter
                  </AllowedRowsButton>
                  <AllowedRowsButton
                    rows={jobs}
                    rule="job.manage"
                    onClick={(allowed) => {
                      setSelectedJobs(allowed);
                      setBulkEdit("status");
                    }}
                  >
                    <Activity />
                    Change Status
                  </AllowedRowsButton>
                  <ExportMenu {...exportOptions} fetchRows={() => jobs} />
                  <DeleteSelectedButton rows={jobs} rule="job.delete" onDelete={handleBulkDelete} />
                </>
              )}
              server={server}
            />
          )}
        </CardContent>
      </Card>

      <BulkUpdateDialog
        open={bulkEdit !== null}
        onOpenChange={(open) => !open && setBulkEdit(null)}
        title={bulkEdit === "assigned_to" ? "Assign to Recruiter" : "Change Status"}
        description={`Applies to ${plural(selectedJobs.length)}.`}
        label={bulkEdit === "assigned_to" ? "Recruiter" : "New Status"}
        options={
          bulkEdit === "assigned_to"
            ? teamMembers.map((member) => ({ value: member.id, label: formatPersonName(member) || member.email }))
            : JOB_STATUS_OPTIONS
        }
        onApply={handleBulkUpdate}
      />

      {jobImport && (
        <AiImportDialog
          {...JOB_IMPORTS[jobImport]}
          steps={JOB_IMPORT_STEPS}
          submitLabel="Create Draft Job"
          onClose={() => setJobImport(null)}
          {...(jobImport === "file"
            ? { onSubmitFile: (file: File) => createDraftJob(() => jobService.parseJobDescription(file)) }
            : { onSubmitText: (text: string) => createDraftJob(() => jobService.parseJobText(text)) })}
        />
      )}

      {/* The recruiter's own AI pay rate estimation prompt */}
      <Dialog open={showPayRatePromptDialog} onOpenChange={setShowPayRatePromptDialog}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>AI Pay Rate Estimation Prompt</DialogTitle>
            <DialogDescription>
              This is your own prompt; other recruiters have theirs. It is sent to the AI (with the job's title,
              location, currency, skills, experience level, work schedule, and description filled in) to estimate a
              pay/bill rate range automatically when a new job is created. The estimate is always expressed in the job's
              own salary currency, never converted to USD. Use {"{{job_title}}"}, {"{{location}}"}, {"{{currency}}"},{" "}
              {"{{skills}}"}, {"{{experience_level}}"}, {"{{work_schedule}}"}, and {"{{job_description}}"} as
              placeholders.
            </DialogDescription>
          </DialogHeader>
          {loadingPayRatePrompt ? (
            <RowsSkeleton label="Loading prompt" />
          ) : (
            <Textarea
              aria-label="Prompt"
              value={payRatePrompt}
              onChange={(e) => setPayRatePrompt(e.target.value)}
              className="min-h-[220px] font-mono text-sm"
            />
          )}
          <DialogFooter className="flex items-center justify-between sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setPayRatePrompt(defaultPayRatePrompt)}
              disabled={loadingPayRatePrompt}
            >
              Reset to Default
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setShowPayRatePromptDialog(false)}>
                Cancel
              </Button>
              <Button onClick={handleSavePayRatePrompt} disabled={!payRatePrompt.trim()} loading={savingPayRatePrompt}>
                Save
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Jobs;
