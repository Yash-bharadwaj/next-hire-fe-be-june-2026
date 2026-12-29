import { useGoBack } from "@/hooks/useGoBack";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Bot, Calendar, CalendarPlus, Clock, Pencil, Search, UserCog } from "lucide-react";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { NotesPanel } from "@/components/NotesPanel";
import { DetailSkeleton } from "@/components/Skeletons";
import { TasksPanel } from "@/components/TasksPanel";
import { ChangeInterviewerDialog, EditInterviewDialog } from "@/components/interview/InterviewDialogs";
import {
  InterviewApplicantTab,
  InterviewClientTab,
  InterviewOverviewTab,
} from "@/components/interview/InterviewInfoTabs";
import { InterviewRoundsTab } from "@/components/interview/InterviewRoundsTab";
import { DEFAULT_MINUTES, getCandidateName, isAhead } from "@/components/interview/interviewView";
import { DetailHeader } from "@/components/shared/DetailHeader";
import { Button } from "@/components/ui/button";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { ResumeCard } from "@/components/shared/ResumeCard";
import { RecordError } from "@/components/shared/States";
import { ScoreBadge, StatusBadge } from "@/components/shared/StatusBadge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AgentsOfRecord } from "@/components/automation/reports/RecordAgentsCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isAllowed } from "@/lib/access";
import { useAction } from "@/hooks/useAction";
import { useInterviewDetail, useInterviewManagement } from "@/hooks/useInterviews";
import { formatDateTime, formatDuration } from "@/lib/format";
import { interviewService } from "@/services/interviewService";

const InterviewDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const goBack = useGoBack("/dashboard/interviews");
  const { interview, loading, refreshing, error, errorStatus, refresh } = useInterviewDetail(id);
  const { busy: scoring, run } = useAction();
  const { loading: calendarBusy, addToCalendar } = useInterviewManagement();
  const [openDialog, setOpenDialog] = useState<"edit" | "assignment" | null>(null);

  const canManage = isAllowed(interview, "interview.manage");
  const canComment = isAllowed(interview, "interview.comment");

  if (loading) return <DetailSkeleton label="Loading interview" />;
  if (error || !interview) {
    return <RecordError what="interview" error={error} errorStatus={errorStatus} onRetry={refresh} />;
  }

  const { submission } = interview;
  const job = submission?.job;

  const dialog = {
    interview,
    onClose: () => setOpenDialog(null),
    onDone: () => {
      setOpenDialog(null);
      refresh();
    },
  };

  const handleScore = async () => {
    const scored = await run(() => interviewService.assignAiAgent(interview.id), {
      success: ({ message }) => message || "AI match score updated",
      failure: "AI scoring is temporarily unavailable",
    });
    if (scored) refresh();
  };

  return (
    <div className="space-y-4">
      <DetailHeader
        recordId={interview.interview_id}
        title={job?.title ? `Interview for ${job.title}` : "Interview"}
        description={[getCandidateName(interview), job?.company_name].filter(Boolean).join(" • ")}
        onBack={goBack}
        badges={
          <>
            <StatusBadge kind="interview" value={interview.status} />
            <StatusBadge kind="interviewType" value={interview.interview_type} />
            {submission?.ai_score != null && <ScoreBadge score={submission.ai_score}>AI match </ScoreBadge>}
          </>
        }
        facts={[
          { icon: Calendar, label: "When", value: formatDateTime(interview.scheduled_at) },
          { icon: Clock, label: "Length", value: formatDuration(interview.duration_minutes || DEFAULT_MINUTES) },
        ]}
        actions={
          <>
            <RefreshButton onClick={refresh} loading={refreshing} />
            {isAhead(interview) && (
              <Button variant="outline" loading={calendarBusy} onClick={() => addToCalendar(interview)}>
                {!calendarBusy && <CalendarPlus />}
                Add to Calendar
              </Button>
            )}
            {canManage && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <ActionsMenuTrigger />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => navigate(`/dashboard/jobs/${job?.id}?openManualSearch=1`)}
                    disabled={!job?.id}
                  >
                    <Search />
                    Manual Search
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setOpenDialog("assignment")}>
                    <UserCog />
                    Change Assignment
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleScore} disabled={scoring}>
                    <Bot />
                    Assign to AI Agent
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {canManage && (
              <Button onClick={() => setOpenDialog("edit")}>
                <Pencil />
                Edit Interview
              </Button>
            )}
          </>
        }
      />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="applicant">Applicant</TabsTrigger>
          {canComment && <TabsTrigger value="client">Client</TabsTrigger>}
          {canComment && <TabsTrigger value="rounds">Rounds</TabsTrigger>}
          <TabsTrigger value="notes">Notes</TabsTrigger>
          {canManage && <TabsTrigger value="tasks">Tasks</TabsTrigger>}
          <TabsTrigger value="documents">Documents</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <InterviewOverviewTab interview={interview} />
          <AgentsOfRecord module="interview" recordId={interview.id} className="mt-6" />
        </TabsContent>
        <TabsContent value="applicant">
          <InterviewApplicantTab interview={interview} isColleague={canComment} />
        </TabsContent>
        <TabsContent value="notes">
          <NotesPanel
            otherReaders="The candidate"
            title="Interview Notes"
            description="Comprehensive notes and feedback from all interview stages"
            notes={interview.notes_history || []}
            canEdit={canComment}
            onAdd={async (data) => {
              await interviewService.addInterviewNote(interview.id, data);
              refresh();
            }}
            onUpdate={async (noteId, data) => {
              await interviewService.updateInterviewNote(interview.id, noteId, data);
              refresh();
            }}
            onDelete={async (noteId) => {
              await interviewService.deleteInterviewNote(interview.id, noteId);
              refresh();
            }}
          />
        </TabsContent>
        <TabsContent value="documents" className="space-y-6">
          <ResumeCard title="Candidate Resume" documentKey={submission?.candidate?.resume_url} />
          <DocumentsPanel
            title="Interview Documents"
            documents={interview.attachments || []}
            canEdit={canComment}
            onUpload={async (data) => {
              await interviewService.addInterviewAttachment(interview.id, data);
              refresh();
            }}
          />
        </TabsContent>
        {canComment && submission && (
          <>
            <TabsContent value="client">
              <InterviewClientTab interview={interview} />
            </TabsContent>
            <TabsContent value="rounds">
              <InterviewRoundsTab interviewId={interview.id} submission={submission} />
            </TabsContent>
            {canManage && (
              <TabsContent value="tasks">
                <TasksPanel
                  title="Tasks"
                  scope={{ submission_id: submission.id }}
                  emptyText="No tasks for this interview yet."
                />
              </TabsContent>
            )}
          </>
        )}
      </Tabs>

      {openDialog === "edit" && <EditInterviewDialog {...dialog} />}
      {openDialog === "assignment" && <ChangeInterviewerDialog {...dialog} />}
    </div>
  );
};

export default InterviewDetail;
