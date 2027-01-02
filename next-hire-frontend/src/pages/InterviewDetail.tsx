import { useGoBack } from "@/hooks/useGoBack";
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Calendar, CalendarPlus, Clock, Search, UserCog } from "lucide-react";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { NotesPanel } from "@/components/NotesPanel";
import { DetailSkeleton } from "@/components/Skeletons";
import { TasksPanel } from "@/components/TasksPanel";
import { ChangeInterviewerDialog, useInterviewers } from "@/components/interview/InterviewDialogs";
import {
  InterviewApplicantTab,
  InterviewClientTab,
  InterviewOverviewTab,
} from "@/components/interview/InterviewInfoTabs";
import { InterviewAiTab, InterviewQuestionsTab, InterviewSummaryTab } from "@/components/interview/InterviewWorkTabs";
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
import { AssignToAgentMenu } from "@/components/automation/reports/AssignToAgentMenu";
import { PageAgents } from "@/components/automation/reports/PageAgents";
import { useRecordAgents } from "@/components/automation/reports/useRecordAgents";
import { EditButtons, EditBar } from "@/components/shared/RecordEdit";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isAllowed } from "@/lib/access";
import { useAction } from "@/hooks/useAction";
import { useInterviewDetail, useInterviewManagement } from "@/hooks/useInterviews";
import { useRecordEdit } from "@/hooks/useRecordEdit";
import {
  allInterviewFields,
  interviewFields,
  QUESTION_LIST,
  toInterviewForm,
  toInterviewUpdate,
} from "@/lib/interviewFields";
import { formatDateTime, formatDuration } from "@/lib/format";
import { interviewService } from "@/services/interviewService";

const LISTS = { questions: QUESTION_LIST };

const InterviewDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const goBack = useGoBack("/dashboard/interviews");
  const { interview, loading, refreshing, error, errorStatus, refresh } = useInterviewDetail(id);
  const { busy: scoring, run } = useAction();
  const { loading: calendarBusy, addToCalendar, updateInterview } = useInterviewManagement();
  const [openDialog, setOpenDialog] = useState<"assignment" | null>(null);
  const [tab, setTab] = useState("overview");
  const agents = useRecordAgents("interview", interview?.id);

  const canManage = isAllowed(interview, "interview.manage");
  const canComment = isAllowed(interview, "interview.comment");

  const team = useInterviewers();
  const record = useMemo(() => (interview ? toInterviewForm(interview) : undefined), [interview]);
  const edit = useRecordEdit({
    record,
    fieldsOf: (values) => interviewFields(values, team),
    allFields: allInterviewFields(team),
    lists: LISTS,
    mayEdit: canManage,
    onSave: async (changes, values) => {
      if (!(await updateInterview(interview!.id, toInterviewUpdate(changes, values)))) return false;
      await refresh();
      return true;
    },
  });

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
        onBack={() => void edit.leave(goBack)}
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
          <EditButtons label="Edit Interview" mayEdit={canManage} edit={edit}>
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
                  <AssignToAgentMenu agents={agents} onChosen={(next = "ai") => setTab(next)} />
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </EditButtons>
        }
      />

      <EditBar edit={edit} parts="Notes, tasks and documents" />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="applicant">Applicant</TabsTrigger>
          {canComment && <TabsTrigger value="client">Client</TabsTrigger>}
          {canComment && <TabsTrigger value="rounds">Rounds</TabsTrigger>}
          {canComment && <TabsTrigger value="questions">Questions</TabsTrigger>}
          {canComment && <TabsTrigger value="ai">AI Results</TabsTrigger>}
          {canComment && <TabsTrigger value="summary">Summary</TabsTrigger>}
          <TabsTrigger value="notes">Notes</TabsTrigger>
          {canManage && <TabsTrigger value="tasks">Tasks</TabsTrigger>}
          <TabsTrigger value="documents">Documents</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <InterviewOverviewTab interview={interview} edit={edit} />
        </TabsContent>
        <TabsContent value="applicant">
          <InterviewApplicantTab interview={interview} isColleague={canComment} />
        </TabsContent>
        <TabsContent value="notes" keep={edit.editing}>
          <NotesPanel
            otherReaders="The candidate"
            title="Interview Notes"
            description="Comprehensive notes and feedback from all interview stages"
            notes={interview.notes_history || []}
            {...edit.parts(canComment)}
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
            {...edit.parts(canComment)}
            onUpload={async (data) => {
              await interviewService.addInterviewAttachment(interview.id, data);
              refresh();
            }}
          />
        </TabsContent>
        {canComment && submission && (
          <>
            <TabsContent value="questions">
              <InterviewQuestionsTab interview={interview} edit={edit} canManage={canManage} />
            </TabsContent>
            <TabsContent value="ai">
              <InterviewAiTab
                interview={interview}
                agents={agents}
                canManage={canManage}
                scoring={scoring}
                onScore={handleScore}
              />
            </TabsContent>
            <TabsContent value="summary">
              <InterviewSummaryTab interview={interview} edit={edit} canManage={canManage} />
            </TabsContent>
            <TabsContent value="client">
              <InterviewClientTab interview={interview} />
            </TabsContent>
            <TabsContent value="rounds">
              <InterviewRoundsTab interviewId={interview.id} submission={submission} />
            </TabsContent>
            {canManage && (
              <TabsContent value="tasks" keep={edit.editing}>
                <TasksPanel
                  title="Tasks"
                  {...edit.parts()}
                  scope={{ submission_id: submission.id }}
                  emptyText="No tasks for this interview yet."
                />
              </TabsContent>
            )}
          </>
        )}
      </Tabs>
      <PageAgents agents={agents} tab={tab} mainTab="ai" />

      {openDialog === "assignment" && <ChangeInterviewerDialog {...dialog} />}
    </div>
  );
};

export default InterviewDetail;
