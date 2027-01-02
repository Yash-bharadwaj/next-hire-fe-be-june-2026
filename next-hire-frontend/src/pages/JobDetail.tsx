import { runBulk } from "@/lib/bulk";
import { useGoBack } from "@/hooks/useGoBack";
import { toastWithUndo } from "@/lib/toastWithUndo";
import { getErrorMessage } from "@/lib/errors";
import { FindById } from "@/components/shared/FindById";
import { DetailHeader } from "@/components/shared/DetailHeader";
import { RecordError } from "@/components/shared/States";
import { FINISHED_STATUSES, getStatusLabel } from "@/lib/status";
import { StatusBadge, ConfidentialBadge } from "@/components/shared/StatusBadge";
import { useEffect, useMemo, useState } from "react";
import { BulkUpdateDialog } from "@/components/BulkUpdateDialog";
import { AssignToAgentMenu } from "@/components/automation/reports/AssignToAgentMenu";
import { PageAgents } from "@/components/automation/reports/PageAgents";
import { useRecordAgents } from "@/components/automation/reports/useRecordAgents";
import { useLocation, useParams, useNavigate, useSearchParams } from "react-router-dom";
import { isAllowed } from "@/lib/access";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MapPin, Banknote, Calendar, User, Brain, UserCog, ArrowLeft, Sparkles, UserPlus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { recruiterService, type SameClientJob } from "@/services/recruiterService";
import { JobProfitabilityPanel } from "@/components/JobProfitabilityPanel";
import { useJobProfitability, formatPct } from "@/hooks/useJobProfitability";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { NotesPanel, NoteRecord } from "@/components/NotesPanel";
import { DocumentsPanel, DocumentRecord } from "@/components/DocumentsPanel";
import { DetailSkeleton } from "@/components/Skeletons";

import { useQueryClient } from "@tanstack/react-query";
import { JobOverviewTab } from "@/components/job-detail/JobOverviewTab";
import { averageHourlyRate, getJobView } from "@/components/job-detail/jobView";
import { JobEditSections } from "@/components/job-form/JobEditSections";
import { SameJobDialog } from "@/components/job-form/SameJobDialog";
import { useJobEdit } from "@/components/job-form/useJobEdit";
import { EditButtons, EditBar } from "@/components/shared/RecordEdit";
import { JobStatsTab } from "@/components/job-detail/JobStatsTab";
import { JobTeamTab } from "@/components/job-detail/JobTeamTab";
import { JobTimelineTab } from "@/components/job-detail/JobTimelineTab";
import { ManualSearchDialog } from "@/components/job-detail/ManualSearchDialog";
import { SourcingFunnel } from "@/components/job-detail/SourcingFunnel";
import { TasksPanel } from "@/components/TasksPanel";
import { PayRateDialog } from "@/components/jobs/PayRateDialog";
import { useAccess } from "@/hooks/useAccess";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMoveSubmission } from "@/hooks/useMoveSubmission";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { formatDate, formatFullName, formatPersonName } from "@/lib/format";
import { MAX_PAGE_SIZE } from "@/lib/constants";
import type { Submission, SubmissionStatus } from "@/services/submissionService";

const NO_SUBMISSIONS: Submission[] = [];

// The server sends at most 100 at a time, and the funnel shows all of them.
const loadAllSubmissions = async (jobId: string): Promise<Submission[]> => {
  const loadPage = async (page: number) =>
    (await recruiterService.getJobSubmissions(jobId, { page, limit: MAX_PAGE_SIZE })).data;
  const first = await loadPage(1);
  const otherPages = Array.from({ length: first.pagination.totalPages - 1 }, (_, index) => loadPage(index + 2));
  const others = await Promise.all(otherPages);
  return [first, ...others].flatMap((page) => page.submissions ?? []);
};

const JobDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const goBack = useGoBack("/dashboard/jobs");
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const teamOptions = useTeamMembers();
  const [activeTab, setActiveTab] = useState("overview");

  // Job data - fetched from the recruiter-scoped endpoint so the same
  // request resolves the client, client contact, primary recruiter, and
  // account manager associations needed throughout this page.
  const {
    data: job,
    loading,
    error,
    errorStatus,
    refresh,
  } = useApiQuery({
    key: ["recruiter-job", id],
    load: async () => (await recruiterService.getJobDetails(id!)).data.job,
    enabled: !!id,
    failureMessage: "Couldn't fetch job",
  });
  const agents = useRecordAgents("job", job?.id);
  const profitabilityState = useJobProfitability(isAllowed(job, "job.viewFigures") ? job?.id : undefined);

  const edit = useJobEdit({
    job,
    mayEdit: isAllowed(job, "job.manage"),
    alsoChanged: profitabilityState.isDirty,
    onSaveOthers: profitabilityState.handleSave,
    onCancel: () => void profitabilityState.refetch(),
    onSaved: refresh,
    onProblem: () => setActiveTab("overview"),
  });
  // A draft that the AI made of a posting that is here already. See Jobs.tsx.
  const { taken_number } = (useLocation().state ?? {}) as { taken_number?: string };
  const [importedSame, setImportedSame] = useState<SameClientJob | null>(null);
  useEffect(() => {
    if (!taken_number) return;
    // Without an answer there is only no popup.
    void recruiterService.findJobWithClientNumber(taken_number).then(setImportedSame, () => undefined);
  }, [taken_number]);

  const submissionsKey = ["job-submissions", id];
  const { data: loadedSubmissions, refresh: refreshSubmissions } = useApiQuery({
    key: submissionsKey,
    load: () => loadAllSubmissions(id!),
    enabled: !!id,
    failureMessage: "Couldn't load this job's candidates",
  });
  const submissions = loadedSubmissions ?? NO_SUBMISSIONS;
  const sourcedCandidateIds = useMemo(
    () => new Set(submissions.map((submission) => submission.candidate_id)),
    [submissions],
  );

  const moveSubmission = useMoveSubmission();

  // The card moves straight away, and goes back if the server refuses.
  const handleMoveSubmission = async (submissionId: string, stageId: string) => {
    const status = stageId as SubmissionStatus;
    const before = submissions.find((submission) => submission.id === submissionId)?.status;
    queryClient.setQueryData<Submission[]>(submissionsKey, (current) =>
      current?.map((submission) => (submission.id === submissionId ? { ...submission, status } : submission)),
    );
    try {
      const outcome = await moveSubmission(submissionId, { status });
      if (outcome === "kept") {
        queryClient.setQueryData(submissionsKey, submissions);
        return;
      }
      const message = `Moved to ${getStatusLabel("submission", status)}`;
      // Hiring someone also records a placement, which moving the card back would not remove.
      if (before && before !== status && status !== "hired" && outcome === "moved") {
        toastWithUndo(message, () => handleMoveSubmission(submissionId, before));
      } else toast.success(message);
    } catch (err) {
      queryClient.setQueryData(submissionsKey, submissions);
      toast.error(getErrorMessage(err, "Couldn't update status"));
    }
  };

  const handleScore = async (unscored: Submission[]) => {
    await runBulk(unscored, (submission) => recruiterService.assignSubmissionAiAgent(submission.id), {
      noun: "candidate",
      nameOf: ({ candidate }) => formatFullName(candidate) || "A candidate",
      verb: "scored",
      // The AI service refuses more than a few at a time.
      parallel: 2,
    });
    await queryClient.invalidateQueries({ queryKey: submissionsKey });
  };

  // Other pages link here with ?openManualSearch=1 to open the search directly.
  const [showManualSearch, setShowManualSearch] = useState(false);
  const openManualSearch = () => setShowManualSearch(true);
  useEffect(() => {
    if (searchParams.get("openManualSearch") !== "1") return;
    setShowManualSearch(true);
    setSearchParams(
      (current) => {
        current.delete("openManualSearch");
        return current;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  // Normalize notes_history/attachments into the shapes NotesPanel/
  // DocumentsPanel expect. Entries written before the backend moved to the
  // richer createNoteHandlers shape lack id/category/etc (notes) or
  // id/document_type/valid_from (attachments) - synthesize stable
  // placeholders for those so they still display (edit/delete on a legacy
  // entry will cleanly 404, since it never had a real backend id).
  const normalizedJobNotes: NoteRecord[] = (job?.notes_history || []).map((note, idx) =>
    note.id !== undefined
      ? note
      : {
          id: `legacy-${idx}`,
          title: "",
          content: note.note || "",
          category: "general" as const,
          isPrivate: false,
          tags: [],
          author: note.by === user?.id ? "You" : "Recruiter",
          by: note.by,
          at: note.at,
        },
  );

  const normalizedJobAttachments: DocumentRecord[] = (job?.attachments || []).map((att, idx) =>
    att.id !== undefined
      ? att
      : {
          id: `legacy-${idx}`,
          url: att.url,
          name: att.name,
          document_type: "OTHER" as const,
          valid_from: att.at,
          at: att.at,
        },
  );

  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [showPayRate, setShowPayRate] = useState(false);
  const { seesPay } = useAccess();

  const handleAssignJob = async (recruiterId: string) => {
    if (!id) return;
    try {
      await recruiterService.updateJob(id, { assigned_to: recruiterId });
      toast.success("Job reassigned");
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't change the assignment"));
    }
  };

  const hiredCandidates = submissions.filter((submission) => submission.status === "hired").length;
  const rejectedCandidates = submissions.filter((submission) => submission.status === "rejected").length;
  const withdrawnCandidates = submissions.filter((submission) => submission.status === "withdrawn").length;
  const totalCandidates = submissions.length || job?.submission_count || 0;
  const sourcingFunnelCandidates = submissions.filter(({ status }) => !FINISHED_STATUSES.includes(status)).length;

  if (loading) {
    return <DetailSkeleton label="Loading job details" />;
  }

  // Error state
  if (!job) {
    return (
      <RecordError
        what="job"
        error={error}
        errorStatus={errorStatus}
        action={
          <Button onClick={() => navigate("/dashboard/jobs")}>
            <ArrowLeft />
            Back to Jobs
          </Button>
        }
      />
    );
  }

  const mayManage = isAllowed(job, "job.manage");
  const seesFigures = isAllowed(job, "job.viewFigures");
  const currentJob = getJobView(job);
  const hourlyRate = averageHourlyRate(job);
  const assignedName = currentJob.assignedToName || currentJob.primaryRecruiterName;

  return (
    <div className="space-y-4">
      <DetailHeader
        recordId={job.job_id || `#${String(currentJob.id ?? "").slice(0, 8)}`}
        title={currentJob.jobTitle}
        description={currentJob.experience}
        onBack={() => void edit.leave(goBack)}
        badges={
          <>
            <StatusBadge kind="job" value={job.status} />
            <StatusBadge kind="priority" value={job.priority}>
              {getStatusLabel("priority", job.priority)} Priority
            </StatusBadge>
            {job.is_confidential && <ConfidentialBadge />}
          </>
        }
        actions={
          <EditButtons label="Edit Job" mayEdit={mayManage} edit={edit}>
            <FindById noun="job" endpoint="/recruiter/jobs" rowsKey="jobs" idField="job_id" path="/dashboard/jobs" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ActionsMenuTrigger />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                <DropdownMenuItem disabled={!isAllowed(job, "job.assign")} onClick={() => setAssignDialogOpen(true)}>
                  <UserCog />
                  Change Assignment
                </DropdownMenuItem>
                {seesPay && (
                  <DropdownMenuItem disabled={!mayManage} onClick={() => setShowPayRate(true)}>
                    <Sparkles />
                    AI Pay Rate
                  </DropdownMenuItem>
                )}
                <AssignToAgentMenu agents={agents} onChosen={(tab = "overview") => setActiveTab(tab)} />
              </DropdownMenuContent>
            </DropdownMenu>
            {job.status === "active" && mayManage && (
              <Button variant="outline" onClick={openManualSearch}>
                <UserPlus />
                Add Candidates
              </Button>
            )}
          </EditButtons>
        }
        facts={[
          { icon: Banknote, label: "Pay", value: currentJob.salary },
          {
            icon: Brain,
            label: "Estimated Billing Rate",
            value:
              seesFigures && currentJob.estimatedBilling
                ? `${currentJob.estimatedBilling} estimated billing`
                : undefined,
          },
          { icon: MapPin, label: "Location", value: currentJob.state || job.location || job.city || "Remote" },
          { icon: Calendar, label: "Posted", value: `Posted ${formatDate(currentJob.createdOn)}` },
          {
            icon: User,
            label: "Assigned To",
            value: assignedName ? `Assigned to ${assignedName}` : "Not assigned yet",
          },
        ]}
        figures={[
          { label: "Total Candidates", value: totalCandidates },
          { label: "Sourcing Funnel", value: sourcingFunnelCandidates },
          { label: "Hired", value: hiredCandidates },
          { label: "Rejected", value: rejectedCandidates },
          { label: "Withdrawn", value: withdrawnCandidates },
          ...(seesFigures
            ? [
                {
                  label: job.job_type === "contract" ? "Bill Rate" : "Estimated Pay Rate",
                  value: hourlyRate && `${hourlyRate}/hr`,
                },
                {
                  label: "Gross Margin",
                  value: profitabilityState.loading
                    ? "…"
                    : formatPct(profitabilityState.totals.grossMargin, profitabilityState.totals.totalRevenue),
                },
                {
                  label: "Net Margin",
                  value: profitabilityState.loading
                    ? "…"
                    : formatPct(profitabilityState.totals.netMargin, profitabilityState.totals.totalRevenue),
                },
              ]
            : []),
        ]}
      />

      <EditBar edit={edit} parts="Team members, notes, tasks and documents" />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="sourcing-funnel">Sourcing Funnel</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
          <TabsTrigger value="attachments">Attachments</TabsTrigger>
          <TabsTrigger value="todos">Tasks</TabsTrigger>
          <TabsTrigger value="team">Team</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="stats">Stats</TabsTrigger>
          {seesFigures && <TabsTrigger value="profitability">Profitability</TabsTrigger>}
        </TabsList>
        <TabsContent value="overview" className="space-y-6">
          <JobOverviewTab
            job={job}
            view={currentJob}
            hiredCount={hiredCandidates}
            agents={agents}
            onChanged={refresh}
            fields={edit.editing ? <JobEditSections job={job} edit={edit} /> : undefined}
          />
        </TabsContent>

        <TabsContent value="sourcing-funnel" className="space-y-4">
          <SourcingFunnel
            submissions={submissions}
            onMove={handleMoveSubmission}
            onAddCandidates={mayManage ? openManualSearch : undefined}
            onScore={handleScore}
          />
        </TabsContent>

        <TabsContent value="notes" keep={edit.editing} className="space-y-6">
          <NotesPanel
            {...edit.parts(mayManage)}
            title="Job Notes & Comments"
            description="Internal notes and feedback about this job"
            notes={normalizedJobNotes}
            onAdd={async (data) => {
              if (!id) return;
              await recruiterService.addJobNote(id, data);
              refresh();
            }}
            onUpdate={async (noteId, data) => {
              if (!id) return;
              await recruiterService.updateJobNote(id, noteId, data);
              refresh();
            }}
            onDelete={async (noteId) => {
              if (!id) return;
              await recruiterService.deleteJobNote(id, noteId);
              refresh();
            }}
          />
        </TabsContent>

        <TabsContent value="attachments" className="space-y-6">
          <DocumentsPanel
            {...edit.parts(mayManage)}
            title="Job Attachments"
            documents={normalizedJobAttachments}
            onUpload={async (data) => {
              if (!id) return;
              await recruiterService.addJobAttachment(id, data);
              refresh();
            }}
            onDelete={async (attachmentId) => {
              if (!id) return;
              await recruiterService.deleteJobAttachment(id, attachmentId);
              refresh();
            }}
          />
        </TabsContent>

        <TabsContent value="timeline" className="space-y-6">
          <JobTimelineTab job={job} submissions={submissions} notes={normalizedJobNotes} />
        </TabsContent>

        <TabsContent value="stats" className="space-y-6">
          <JobStatsTab job={job} submissions={submissions} />
        </TabsContent>

        <TabsContent value="todos" keep={edit.editing} className="space-y-6">
          <TasksPanel
            {...edit.parts()}
            title="Job Tasks"
            scope={{ job_id: job.id }}
            emptyText="No tasks for this job yet."
          />
        </TabsContent>

        <TabsContent value="team" className="space-y-6">
          <JobTeamTab job={job} editing={edit.editing} />
        </TabsContent>

        <TabsContent value="profitability" className="space-y-6">
          <JobProfitabilityPanel state={profitabilityState} job={job} canEdit={edit.editing} />
        </TabsContent>
      </Tabs>
      <PageAgents agents={agents} tab={activeTab} />

      <ManualSearchDialog
        jobId={job.id}
        jobTitle={job.title}
        sourcedCandidateIds={sourcedCandidateIds}
        open={showManualSearch}
        onOpenChange={setShowManualSearch}
        onAdded={refreshSubmissions}
      />

      {importedSame && (
        <SameJobDialog same={importedSame} closeLabel="Keep the Draft" onClose={() => setImportedSame(null)}>
          The posting has the number of a job that you have already. The draft was saved without the number, so that you
          can compare the two.
        </SameJobDialog>
      )}

      {showPayRate && <PayRateDialog job={job} onEstimated={refresh} onClose={() => setShowPayRate(false)} />}

      <BulkUpdateDialog
        open={assignDialogOpen}
        onOpenChange={setAssignDialogOpen}
        title="Change Assignment"
        description={`Choose who works on ${currentJob.jobTitle}.`}
        label="Recruiter"
        options={teamOptions.map((member) => ({
          value: member.id,
          label: formatPersonName(member) ?? member.email,
        }))}
        onApply={handleAssignJob}
      />
    </div>
  );
};

export default JobDetail;
