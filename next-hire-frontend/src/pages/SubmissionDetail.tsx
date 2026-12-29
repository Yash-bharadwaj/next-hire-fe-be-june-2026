import { useGoBack } from "@/hooks/useGoBack";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Bot,
  Calendar,
  Clock,
  Banknote,
  Pencil,
  Search,
  Star,
  Trash2,
  TrendingUp,
  UserCog,
  Video,
} from "lucide-react";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { JobProfitabilityPanel } from "@/components/JobProfitabilityPanel";
import { NotesPanel } from "@/components/NotesPanel";
import { ScheduleInterviewDialog } from "@/components/interview/InterviewDialogs";
import { DetailSkeleton } from "@/components/Skeletons";
import { TasksPanel } from "@/components/TasksPanel";
import { DetailHeader } from "@/components/shared/DetailHeader";
import { RecordError } from "@/components/shared/States";
import { ResumeCard } from "@/components/shared/ResumeCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Timeline } from "@/components/shared/Timeline";
import { ChangeAssignmentDialog, ChangeStatusDialog } from "@/components/submission/SubmissionDialogs";
import { SubmissionMatchingTab } from "@/components/submission/SubmissionMatchingTab";
import { SubmissionOverviewTab } from "@/components/submission/SubmissionOverviewTab";
import { SubmissionPitchTab } from "@/components/submission/SubmissionPitchTab";
import { getCandidateName, getNextInterview, getSubmissionEvents } from "@/components/submission/submissionView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AgentsOfRecord } from "@/components/automation/reports/RecordAgentsCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isAllowed } from "@/lib/access";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { useJobProfitability } from "@/hooks/useJobProfitability";
import { useSubmission, useSubmissionManagement } from "@/hooks/useSubmissions";
import { useTasks } from "@/hooks/useTasks";
import { formatDate, formatDateTime, formatDay, formatPay, formatYears } from "@/lib/format";
import { computeSkillMatrix, summarizeSkillMatrix } from "@/lib/skillMatching";
import { recruiterService } from "@/services/recruiterService";
import { submissionService, type Submission } from "@/services/submissionService";

const LIST_PATH = "/dashboard/submissions";

type OpenDialog = "status" | "assignment" | "interview" | null;

interface ActionsProps {
  submission: Submission;
  scoring: boolean;
  onScore: () => void;
  onOpen: (dialog: OpenDialog) => void;
}

/** Reviewed, and waiting for an interview to be planned. */
const READY_FOR_INTERVIEW = ["submitted", "under_review", "shortlisted"];

const RecruiterActions = ({ submission, scoring, onScore, onOpen }: ActionsProps) => {
  const navigate = useNavigate();
  const readyForInterview = READY_FOR_INTERVIEW.includes(submission.status);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <ActionsMenuTrigger />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => onOpen("status")}>
            <Pencil />
            Update Status
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onOpen("interview")}>
            <Calendar />
            Schedule Interview
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate(`/dashboard/jobs/${submission.job_id}?openManualSearch=1`)}>
            <Search />
            Manual Search
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!isAllowed(submission.job, "job.assign")} onClick={() => onOpen("assignment")}>
            <UserCog />
            Change Assignment
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onScore} disabled={scoring}>
            <Bot />
            Assign to AI Agent
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {readyForInterview ? (
        <Button onClick={() => onOpen("interview")}>
          <Calendar />
          Schedule Interview
        </Button>
      ) : (
        <Button onClick={() => onOpen("status")}>
          <Pencil />
          Update Status
        </Button>
      )}
    </>
  );
};

const SubmissionDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const goBack = useGoBack(LIST_PATH);
  const confirm = useConfirm();
  const { submission, loading, error, errorStatus, refresh } = useSubmission(id);
  const { withdrawApplication } = useSubmissionManagement();
  const { busy: scoring, run } = useAction();
  const [openDialog, setOpenDialog] = useState<OpenDialog>(null);

  const canManage = isAllowed(submission, "submission.manage");
  const canSeeFigures = isAllowed(submission?.job, "job.viewFigures");
  const profitability = useJobProfitability(canSeeFigures ? submission?.job_id : undefined);
  const { tasks } = useTasks({ submission_id: submission?.id }, canManage);

  if (loading) return <DetailSkeleton label="Loading submission" />;
  if (error || !submission) {
    return (
      <RecordError
        what="submission"
        error={error}
        errorStatus={errorStatus}
        action={
          <Button onClick={() => navigate(LIST_PATH)}>
            <ArrowLeft />
            Back to Submissions
          </Button>
        }
      />
    );
  }

  const { candidate, job } = submission;
  const skillMatrix = computeSkillMatrix(job, candidate);
  const nextInterview = getNextInterview(submission);

  const closeDialog = () => setOpenDialog(null);
  const dialog = {
    submission,
    onClose: closeDialog,
    onDone: () => {
      closeDialog();
      refresh();
    },
  };

  const handleScore = async () => {
    const scored = await run(() => recruiterService.assignSubmissionAiAgent(submission.id), {
      success: ({ message }) => message || "AI match score updated",
      failure: "AI scoring is temporarily unavailable",
    });
    if (scored) refresh();
  };

  const handleWithdraw = async () => {
    const confirmed = await confirm({
      title: "Withdraw this application?",
      description: "You won't be able to undo this action.",
      confirmText: "Withdraw",
      variant: "destructive",
    });
    if (confirmed && (await withdrawApplication(submission.id))) navigate(LIST_PATH);
  };

  return (
    <div className="space-y-6 pb-10">
      <DetailHeader
        title={getCandidateName(submission)}
        description={
          <span>
            Applied for{" "}
            <Link
              to={`/dashboard/jobs/${submission.job_id}`}
              className="font-medium text-foreground hover:text-blue-700 hover:underline"
            >
              {job?.title}
            </Link>{" "}
            at {job?.company_name}
          </span>
        }
        badges={
          <>
            <StatusBadge kind="submission" value={submission.status} />
            {submission.ai_score != null && (
              <Badge variant="outline" className="flex items-center gap-1">
                <Star className="size-4 text-yellow-500" />
                {submission.ai_score}% match
              </Badge>
            )}
          </>
        }
        onBack={() => void profitability.leave(goBack)}
        actions={
          canManage ? (
            <RecruiterActions submission={submission} scoring={scoring} onScore={handleScore} onOpen={setOpenDialog} />
          ) : (
            isAllowed(submission, "submission.withdraw") &&
            submissionService.canWithdraw(submission.status) && (
              <Button variant="destructive" onClick={handleWithdraw}>
                <Trash2 />
                Withdraw Application
              </Button>
            )
          )
        }
        facts={[
          { icon: Calendar, label: "Submitted", value: `Submitted ${formatDate(submission.submitted_at)}` },
          {
            icon: Banknote,
            label: job?.job_type === "contract" ? "Bill Rate" : "Salary",
            value: job ? formatPay(job) : null,
          },
          {
            icon: Clock,
            label: "Available From",
            value: submission.availability_date && `Available from ${formatDay(submission.availability_date)}`,
          },
          {
            icon: Video,
            label: "Next Interview",
            value: nextInterview && `Interview ${formatDateTime(nextInterview.scheduled_at)}`,
          },
          { icon: TrendingUp, label: "Experience", value: formatYears(candidate?.experience_years) },
        ]}
      />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          {canManage && <TabsTrigger value="matching">AI Matching</TabsTrigger>}
          <TabsTrigger value="notes">Notes</TabsTrigger>
          {canManage && <TabsTrigger value="tasks">Tasks</TabsTrigger>}
          <TabsTrigger value="documents">Documents</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          {canSeeFigures && <TabsTrigger value="profitability">Profitability</TabsTrigger>}
          {canManage && <TabsTrigger value="pitch">Pitch</TabsTrigger>}
        </TabsList>

        <TabsContent value="overview">
          <SubmissionOverviewTab
            submission={submission}
            skills={summarizeSkillMatrix(skillMatrix)}
            canManage={canManage}
            openTaskCount={tasks.filter(({ status }) => status !== "completed").length}
          />
          <AgentsOfRecord module="submission" recordId={submission.id} className="mt-6" />
        </TabsContent>

        <TabsContent value="notes">
          <NotesPanel
            otherReaders="The candidate and their vendor"
            title="Submission Notes"
            description="Keep track of important observations and updates"
            notes={submission.notes_history || []}
            canEdit={canManage}
            onAdd={async (data) => {
              await recruiterService.addSubmissionNote(submission.id, data);
              refresh();
            }}
            onUpdate={async (noteId, data) => {
              await recruiterService.updateSubmissionNote(submission.id, noteId, data);
              refresh();
            }}
            onDelete={async (noteId) => {
              await recruiterService.deleteSubmissionNote(submission.id, noteId);
              refresh();
            }}
          />
        </TabsContent>

        <TabsContent value="documents" className="space-y-6">
          <ResumeCard documentKey={submission.resume_url || candidate?.resume_url} />
          <DocumentsPanel
            title="Submission Documents"
            documents={submission.attachments || []}
            canEdit={canManage}
            onUpload={async (data) => {
              await recruiterService.addSubmissionAttachment(submission.id, data);
              refresh();
            }}
          />
        </TabsContent>

        <TabsContent value="timeline">
          <Card>
            <CardHeader>
              <CardTitle>Activity Timeline</CardTitle>
              <CardDescription>Complete history of submission activities and changes</CardDescription>
            </CardHeader>
            <CardContent>
              <Timeline events={getSubmissionEvents(submission)} />
            </CardContent>
          </Card>
        </TabsContent>

        {canManage && (
          <>
            <TabsContent value="matching">
              <SubmissionMatchingTab
                submission={submission}
                skillMatrix={skillMatrix}
                scoring={scoring}
                onScore={handleScore}
              />
            </TabsContent>
            <TabsContent value="tasks">
              <TasksPanel
                title="Tasks"
                scope={{ submission_id: submission.id }}
                emptyText="No tasks for this submission yet."
              />
            </TabsContent>
            <TabsContent value="profitability">
              <JobProfitabilityPanel state={profitability} job={job} />
            </TabsContent>
            <TabsContent value="pitch">
              <SubmissionPitchTab submission={submission} skillMatrix={skillMatrix} />
            </TabsContent>
          </>
        )}
      </Tabs>

      {openDialog === "status" && <ChangeStatusDialog {...dialog} />}
      {openDialog === "assignment" && <ChangeAssignmentDialog {...dialog} />}
      {openDialog === "interview" && <ScheduleInterviewDialog {...dialog} />}
    </div>
  );
};

export default SubmissionDetail;
