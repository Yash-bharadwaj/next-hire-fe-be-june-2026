import { useNavigate } from "react-router-dom";
import { Building2, Calendar, DollarSign, ExternalLink, Eye, MapPin, Trash2 } from "lucide-react";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { Banner } from "@/components/shared/Banner";
import { IconLine } from "@/components/shared/Facts";
import { StatusBadge } from "@/components/shared/StatusBadge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatCurrency, formatDateTime, formatFullName } from "@/lib/format";
import type { Submission } from "@/services/submissionService";
import { CoverLetter } from "./CoverLetter";
import { getNextStep } from "./nextStep";

interface MySubmissionCardProps {
  submission: Submission;
  onShowTimeline: () => void;
  /** Only while the application can still be withdrawn. */
  onWithdraw?: () => void;
}

/** One application, as the candidate or vendor who sent it sees it. */
export const MySubmissionCard = ({ submission, onShowTimeline, onWithdraw }: MySubmissionCardProps) => {
  const navigate = useNavigate();
  const { job, candidate, latestInterview } = submission;
  const nextStep = getNextStep(submission);
  return (
    <div className="flex items-start justify-between rounded-lg border p-4 transition-shadow hover:shadow-md">
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-base font-semibold text-foreground">{job?.title}</h3>
          <StatusBadge kind="submission" value={submission.status} />
        </div>
        {candidate && <p className="text-sm font-medium text-foreground">{formatFullName(candidate)}</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <IconLine icon={Building2}>{job?.company_name}</IconLine>
          <IconLine icon={MapPin}>{job?.location}</IconLine>
          <IconLine icon={Calendar}>Applied: {formatDateTime(submission.submitted_at)}</IconLine>
          <IconLine icon={DollarSign}>
            {!!submission.expected_salary &&
              `Expected: ${formatCurrency(submission.expected_salary, job?.salary_currency)}`}
          </IconLine>
        </div>
        {nextStep && (
          <p className="text-sm text-foreground/80">
            <span className="font-medium text-foreground">Next:</span> {nextStep}
          </p>
        )}
        <CoverLetter text={submission.cover_letter} />
        {latestInterview && (
          <Banner title="Interview scheduled">
            <p>{formatDateTime(latestInterview.scheduled_at)}</p>
            {latestInterview.meeting_link && (
              <a
                href={latestInterview.meeting_link}
                target="_blank"
                rel="noreferrer"
                className="text-blue-700 underline"
              >
                Join meeting
              </a>
            )}
          </Banner>
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <RowActionsTrigger />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => navigate(`/job/${submission.job_id}`)}>
            <Eye />
            View Job Details
          </DropdownMenuItem>
          {onWithdraw && (
            <DropdownMenuItem variant="destructive" onClick={onWithdraw}>
              <Trash2 />
              Withdraw Application
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onShowTimeline}>
            <ExternalLink />
            View Timeline
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
