import { isAllowed } from "@/lib/access";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Calendar, CheckCircle, Clock, Pencil, Eye, Trash2, User, XCircle } from "lucide-react";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { IconLine } from "@/components/shared/Facts";
import { countStatuses, groupBy, JobGroup, OPEN_UP_TO } from "@/components/shared/JobGroup";
import { StarRating } from "@/components/shared/StarRating";
import { ScoreBadge, StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { UserAvatar } from "@/components/shared/UserAvatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/hooks/use-confirm";
import { useInterviewManagement } from "@/hooks/useInterviews";
import { formatDateTime, formatDuration } from "@/lib/format";
import type { Interview } from "@/services/interviewService";
import { EditInterviewDialog } from "./InterviewDialogs";
import {
  canCancel,
  isAhead,
  DEFAULT_MINUTES,
  getCandidateName,
  getInterviewerName,
  getPlace,
  TYPE_ICONS,
} from "./interviewView";

interface InterviewMenuProps {
  interview: Interview;
  onEdit: () => void;
  onChanged: () => void;
}

const InterviewMenu = ({ interview, onEdit, onChanged }: InterviewMenuProps) => {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { completeInterview, cancelInterview, deleteInterview, sendReminder } = useInterviewManagement();

  const handleComplete = async () => {
    if (await completeInterview(interview.id)) onChanged();
  };
  const handleCancel = async () => {
    const agreed = await confirm({
      title: "Cancel this interview?",
      description: isAhead(interview)
        ? "The candidate gets an email, and it leaves their calendar. It stays in the list as cancelled."
        : "It stays in the list as cancelled.",
      cancelText: "Keep It",
      confirmText: "Cancel Interview",
      variant: "destructive",
    });
    if (agreed && (await cancelInterview(interview.id))) onChanged();
  };
  const handleDelete = async () => {
    const agreed = await confirm({
      title: "Delete this interview?",
      description: isAhead(interview)
        ? "The candidate gets an email that it is cancelled. This action cannot be undone."
        : "This action cannot be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (agreed && (await deleteInterview(interview.id))) onChanged();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <RowActionsTrigger />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => navigate(`/dashboard/interviews/${interview.id}`)}>
          <Eye />
          View Details
        </DropdownMenuItem>
        {isAllowed(interview, "interview.manage") && (
          <>
            <DropdownMenuItem onClick={onEdit}>
              <Pencil />
              Edit Interview
            </DropdownMenuItem>
            {interview.status === "scheduled" && (
              <>
                <DropdownMenuItem onClick={handleComplete}>
                  <CheckCircle />
                  Mark Complete
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => sendReminder(interview.id)}>
                  <Bell />
                  Send Reminder
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuSeparator />
            {canCancel(interview) && (
              <DropdownMenuItem variant="destructive" onClick={handleCancel}>
                <XCircle />
                Cancel Interview
              </DropdownMenuItem>
            )}
            <DropdownMenuItem variant="destructive" onClick={handleDelete}>
              <Trash2 />
              Delete Interview
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const InterviewCard = (props: InterviewMenuProps) => {
  const navigate = useNavigate();
  const { interview } = props;
  const { submission, rating } = interview;
  const name = getCandidateName(interview);
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border bg-white p-4">
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <UserAvatar name={name} />
          <button
            onClick={() => navigate(`/dashboard/interviews/${interview.id}`)}
            className="font-semibold text-foreground hover:text-blue-700 hover:underline"
          >
            {name}
          </button>
          <StatusBadge kind="interview" value={interview.status} />
          {interview.status === "scheduled" && !isAhead(interview) && (
            <ToneBadge tone="yellow">Outcome Missing</ToneBadge>
          )}
          <StatusBadge kind="interviewType" value={interview.interview_type} />
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <IconLine icon={Calendar}>{formatDateTime(interview.scheduled_at)}</IconLine>
          <IconLine icon={Clock}>{formatDuration(interview.duration_minutes || DEFAULT_MINUTES)}</IconLine>
          <IconLine icon={TYPE_ICONS[interview.interview_type]}>{getPlace(interview)}</IconLine>
          {interview.interviewer && <IconLine icon={User}>Interviewer: {getInterviewerName(interview)}</IconLine>}
        </div>
      </div>
      <div className="flex items-center gap-4">
        {rating && <StarRating value={rating} />}
        {submission?.ai_score != null && <ScoreBadge score={submission.ai_score} suffix=" match" />}
        <InterviewMenu {...props} />
      </div>
    </div>
  );
};

/** "Next interview Dec 29, 2026, 11:30 AM" */
const describeNext = (interviews: Interview[]) => {
  const next = interviews
    .filter((interview) => interview.status === "scheduled" && isAhead(interview))
    .sort((one, other) => one.scheduled_at.localeCompare(other.scheduled_at))[0];
  return next && `Next interview ${formatDateTime(next.scheduled_at)}`;
};

interface InterviewsByJobProps {
  interviews: Interview[];
  /** Counted by the server, because one page may hold only some of a job's interviews. */
  statusCountsByJob?: Record<string, Record<string, number>>;
  onChanged: () => void;
}

/** Interviews grouped by the job they are for. */
export const InterviewsByJob = ({ interviews, statusCountsByJob = {}, onChanged }: InterviewsByJobProps) => {
  const [editing, setEditing] = useState<Interview | null>(null);
  const groups = groupBy(interviews, ({ submission }) => submission?.job?.id ?? "");
  return (
    <div className="space-y-4">
      {groups.map(([jobId, jobInterviews]) => (
        <JobGroup
          key={jobId}
          job={jobInterviews[0].submission?.job}
          kind="interview"
          statusCounts={statusCountsByJob[jobId] ?? countStatuses(jobInterviews)}
          shown={jobInterviews.length}
          isOpen={groups.length <= OPEN_UP_TO}
          note={describeNext(jobInterviews)}
        >
          <div className="space-y-3 p-4">
            {jobInterviews.map((interview) => (
              <InterviewCard
                key={interview.id}
                interview={interview}
                onEdit={() => setEditing(interview)}
                onChanged={onChanged}
              />
            ))}
          </div>
        </JobGroup>
      ))}
      {editing && (
        <EditInterviewDialog
          interview={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
    </div>
  );
};
