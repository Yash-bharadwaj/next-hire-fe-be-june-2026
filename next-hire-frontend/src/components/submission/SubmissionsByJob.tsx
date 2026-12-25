import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Briefcase,
  Calendar,
  Clock,
  Banknote,
  Pencil,
  ExternalLink,
  Eye,
  FileText,
  Mail,
  MessageSquare,
  Paperclip,
  Plus,
} from "lucide-react";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { openDocument } from "@/components/DocumentLink";
import { ScheduleInterviewDialog } from "@/components/interview/InterviewDialogs";
import { countStatuses, GroupArrow, groupBy, JobGroup, OPEN_UP_TO } from "@/components/shared/JobGroup";
import { IconLine } from "@/components/shared/Facts";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { emailEveryone } from "@/lib/bulk";
import { formatCurrency, formatDateTime, formatDay } from "@/lib/format";
import { getStatus, TONE_DOTS } from "@/lib/status";
import type { Submission } from "@/services/submissionService";
import { CoverLetter } from "./CoverLetter";
import { AddAttachmentDialog, AddNoteDialog, ChangeStatusDialog } from "./SubmissionDialogs";
import { getCandidateName } from "./submissionView";

type Action = "status" | "note" | "attachment" | "interview";

interface SubmissionCardProps {
  submission: Submission;
  onAction: (action: Action) => void;
}

const SubmissionCard = ({ submission, onAction }: SubmissionCardProps) => {
  const navigate = useNavigate();
  const { candidate, resume_url } = submission;
  const email = candidate?.user?.email;
  const name = getCandidateName(submission);
  return (
    <div className="flex items-start justify-between rounded-lg border bg-white p-4">
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <UserAvatar name={name} />
          <div className="min-w-0">
            <button
              onClick={() => navigate(`/dashboard/submissions/${submission.id}`)}
              className="text-left font-semibold text-foreground hover:text-blue-700 hover:underline"
            >
              {name}
            </button>
            <p className="truncate text-sm text-muted-foreground">{email}</p>
          </div>
          <StatusBadge kind="submission" value={submission.status} />
        </div>
        <div className="grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-3">
          <IconLine icon={Calendar}>Applied: {formatDateTime(submission.submitted_at)}</IconLine>
          <IconLine icon={Banknote}>
            {!!submission.expected_salary &&
              `Expected: ${formatCurrency(submission.expected_salary, submission.job?.salary_currency)}`}
          </IconLine>
          <IconLine icon={Clock}>
            {submission.availability_date && `Available: ${formatDay(submission.availability_date)}`}
          </IconLine>
        </div>
        <CoverLetter text={submission.cover_letter} />
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <RowActionsTrigger />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => navigate(`/dashboard/submissions/${submission.id}`)}>
            <ExternalLink />
            View Submission Details
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate(`/dashboard/candidates/${submission.candidate_id}`)}>
            <Eye />
            View Candidate Profile
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onAction("status")}>
            <Pencil />
            Update Status
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onAction("note")}>
            <MessageSquare />
            Add Note
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onAction("attachment")}>
            <Paperclip />
            Add Attachment
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!email} onClick={() => emailEveryone([email])}>
            <Mail />
            Send Email
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onAction("interview")}>
            <Calendar />
            Schedule Interview
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!resume_url} onClick={() => openDocument(resume_url)}>
            <FileText />
            Open Resume
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

interface SubmissionsByJobProps {
  submissions: Submission[];
  /** Counted by the server, because one page may hold only some of a job's submissions. */
  statusCountsByJob?: Record<string, Record<string, number>>;
  onShowOnlyJob: (jobId: string) => void;
  onAddCandidate: (jobId: string) => void;
  onChanged: () => void;
}

/** Applications grouped by job, then by status. */
export const SubmissionsByJob = ({
  submissions,
  statusCountsByJob = {},
  onShowOnlyJob,
  onAddCandidate,
  onChanged,
}: SubmissionsByJobProps) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState<{ action: Action; submission: Submission } | null>(null);
  const dialog = open && {
    submission: open.submission,
    onClose: () => setOpen(null),
    onDone: () => {
      setOpen(null);
      onChanged();
    },
  };

  const groups = groupBy(submissions, ({ job_id }) => job_id);
  return (
    <div className="space-y-4">
      {groups.map(([jobId, jobSubmissions]) => (
        <JobGroup
          key={jobId}
          job={jobSubmissions[0].job}
          kind="submission"
          statusCounts={statusCountsByJob[jobId] ?? countStatuses(jobSubmissions)}
          shown={jobSubmissions.length}
          isOpen={groups.length <= OPEN_UP_TO}
          onShowOnlyJob={() => onShowOnlyJob(jobId)}
          menu={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <RowActionsTrigger label="Job actions" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => navigate(`/dashboard/jobs/${jobId}`)}>
                  <Briefcase />
                  View Job Details
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onAddCandidate(jobId)}>
                  <Plus />
                  Add Candidate to Pipeline
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        >
          {groupBy(jobSubmissions, ({ status }) => status).map(([status, group]) => {
            const { label, tone } = getStatus("submission", status);
            return (
              <Collapsible key={status} defaultOpen>
                <CollapsibleTrigger className="group flex w-full items-center justify-between border-b border-border px-4 py-3 pl-10 text-left transition-colors hover:bg-white/70">
                  <div className="flex items-center gap-2">
                    <GroupArrow className="size-4" />
                    <span className={`h-2 w-2 rounded-full ${TONE_DOTS[tone]}`} />
                    <span className="text-sm font-medium text-foreground/80">{label}</span>
                  </div>
                  <ToneBadge tone={tone}>{group.length}</ToneBadge>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-4 bg-white p-4">
                  {group.map((submission) => (
                    <SubmissionCard
                      key={submission.id}
                      submission={submission}
                      onAction={(action) => setOpen({ action, submission })}
                    />
                  ))}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </JobGroup>
      ))}
      {dialog && open.action === "status" && <ChangeStatusDialog {...dialog} />}
      {dialog && open.action === "note" && <AddNoteDialog {...dialog} />}
      {dialog && open.action === "attachment" && <AddAttachmentDialog {...dialog} />}
      {dialog && open.action === "interview" && <ScheduleInterviewDialog {...dialog} />}
    </div>
  );
};
