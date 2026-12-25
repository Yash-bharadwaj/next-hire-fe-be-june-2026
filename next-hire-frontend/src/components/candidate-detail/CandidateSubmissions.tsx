import type { ReactNode } from "react";
import { Send, Video } from "lucide-react";
import { Link } from "react-router-dom";
import { describeJob } from "@/components/candidate-detail/candidateHistory";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState } from "@/components/shared/States";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { formatDateTime } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import type { CandidateInterview, CandidateSubmission } from "@/services/candidateSearchService";

interface HistoryRowProps {
  to: string;
  title: string;
  detail: string;
  badge: ReactNode;
  text?: string | null;
}

const HistoryRow = ({ to, title, detail, badge, text }: HistoryRowProps) => (
  <Link to={to} className="block rounded-lg border border-green-200 p-4 transition-shadow hover:shadow-md">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h4 className="font-semibold text-foreground">{title}</h4>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </div>
      {badge}
    </div>
    {text && <p className="mt-2 line-clamp-2 text-sm text-foreground/80">{text}</p>}
  </Link>
);

interface CandidateSubmissionsTabProps {
  submissions: CandidateSubmission[];
  /** Submissions to jobs this recruiter isn't on. Only their number is known. */
  otherCount: number;
}

export const CandidateSubmissionsTab = ({ submissions, otherCount }: CandidateSubmissionsTabProps) => (
  <SectionCard title="Job Submissions" tone="blue" contentClassName="space-y-4">
    {submissions.length === 0 && (
      <EmptyState icon={Send} title={otherCount ? "Not submitted to your jobs yet" : "Not submitted to a job yet"} />
    )}
    {submissions.map((submission) => (
      <HistoryRow
        key={submission.id}
        to={`/dashboard/submissions/${submission.id}`}
        title={describeJob(submission)}
        detail={`Submitted ${formatDateTime(submission.submitted_at)}`}
        badge={<StatusBadge kind="submission" value={submission.status} />}
        text={submission.notes_history?.at(-1)?.content}
      />
    ))}
    {otherCount > 0 && (
      <p className="text-sm text-muted-foreground">
        Also submitted to {otherCount} {otherCount === 1 ? "job" : "jobs"} you aren't on.
      </p>
    )}
  </SectionCard>
);

interface CandidateInterviewsTabProps {
  interviews: CandidateInterview[];
  submissions: CandidateSubmission[];
}

export const CandidateInterviewsTab = ({ interviews, submissions }: CandidateInterviewsTabProps) => (
  <SectionCard title="Interview History" tone="purple" contentClassName="space-y-4">
    {interviews.length === 0 && <EmptyState icon={Video} title="No interviews yet" />}
    {interviews.map((interview) => {
      const submission = submissions.find(({ id }) => id === interview.submission_id);
      const type = getStatusLabel("interviewType", interview.interview_type);
      return (
        <HistoryRow
          key={interview.id}
          to={`/dashboard/interviews/${interview.id}`}
          title={submission ? describeJob(submission) : "Unknown job"}
          detail={`${type}, ${formatDateTime(interview.scheduled_at)}`}
          badge={<StatusBadge kind="interview" value={interview.status} />}
          text={interview.feedback}
        />
      );
    })}
  </SectionCard>
);
