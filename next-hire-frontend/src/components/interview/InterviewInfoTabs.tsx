import { Link } from "react-router-dom";
import {
  Briefcase,
  Building2,
  Calendar,
  Clock,
  Copy,
  Banknote,
  Hash,
  Link as LinkIcon,
  MapPin,
  MessageSquare,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { Fact, FactGrid, IconLine } from "@/components/shared/Facts";
import { IconButton } from "@/components/shared/IconButton";
import { IconCard } from "@/components/shared/IconCard";
import { ContactLines, ProfileLinks, SkillsFact, TextFact } from "@/components/shared/PersonFacts";
import { EditableFields } from "@/components/shared/RecordEdit";
import { StarRating } from "@/components/shared/StarRating";
import { EmptyState } from "@/components/shared/States";
import { ScoreBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { formatCompactCurrency, formatDateTime, formatDuration, formatPay, formatYears } from "@/lib/format";
import type { RecordEdit } from "@/hooks/useRecordEdit";
import { SCHEDULE_NAMES } from "@/lib/interviewFields";
import { getStatusLabel } from "@/lib/status";
import type { Interview } from "@/services/interviewService";
import { ChosenTime, WhoIsTold } from "./InterviewDialogs";
import { DEFAULT_MINUTES, getCandidateName, getInterviewerName, TYPE_ICONS } from "./interviewView";
import { useAccess } from "@/hooks/useAccess";

const MeetingLink = ({ url }: { url: string }) => {
  const handleCopy = async () => {
    await navigator.clipboard.writeText(url);
    toast.success("Meeting link copied");
  };
  return (
    <IconLine icon={LinkIcon}>
      <span className="flex items-center gap-1">
        <a href={url} target="_blank" rel="noreferrer" className="text-blue-700 underline">
          Join meeting
        </a>
        <IconButton label="Copy Link" icon={Copy} onClick={handleCopy} />
      </span>
    </IconLine>
  );
};

export const InterviewOverviewTab = ({ interview, edit }: { interview: Interview; edit: RecordEdit }) => {
  const job = interview.submission?.job;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <IconCard icon={Calendar} title="Interview">
        <EditableFields edit={edit} names={SCHEDULE_NAMES}>
          <IconLine icon={Calendar}>{formatDateTime(interview.scheduled_at)}</IconLine>
          <IconLine icon={Clock}>{formatDuration(interview.duration_minutes || DEFAULT_MINUTES)}</IconLine>
          <IconLine icon={TYPE_ICONS[interview.interview_type]}>
            {getStatusLabel("interviewType", interview.interview_type)}
          </IconLine>
          <IconLine icon={MapPin}>{interview.location}</IconLine>
          {interview.meeting_link && <MeetingLink url={interview.meeting_link} />}
          <IconLine icon={User}>Interviewer: {getInterviewerName(interview)}</IconLine>
          <IconLine icon={MessageSquare}>{interview.notes && `Notes: ${interview.notes}`}</IconLine>
          {interview.rating && (
            <Fact label="Rating">
              <StarRating value={interview.rating} />
            </Fact>
          )}
          <TextFact label="Feedback" text={interview.feedback} />
        </EditableFields>
        {edit.editing && (
          <>
            <ChosenTime submissionId={interview.submission_id} values={edit.values} />
            <WhoIsTold />
          </>
        )}
      </IconCard>
      <IconCard icon={Briefcase} title="Job">
        {job ? (
          <>
            <p className="font-semibold text-foreground">{job.title}</p>
            <IconLine icon={Building2}>{job.company_name}</IconLine>
            <IconLine icon={MapPin}>{job.location}</IconLine>
            <IconLine icon={Banknote}>{formatPay(job)}</IconLine>
            <IconLine icon={Hash}>{job.job_id}</IconLine>
            <Button asChild variant="link" className="h-auto px-0">
              <Link to={`/dashboard/jobs/${job.id}`}>View Job Details</Link>
            </Button>
          </>
        ) : (
          <EmptyState compact title="The job of this interview no longer exists" />
        )}
      </IconCard>
    </div>
  );
};

export const InterviewApplicantTab = ({ interview, isColleague }: { interview: Interview; isColleague: boolean }) => {
  const { seesPay } = useAccess();
  const { submission } = interview;
  const candidate = submission?.candidate;
  if (!candidate) return <EmptyState title="The candidate of this interview no longer exists" />;
  return (
    <IconCard
      icon={User}
      title={getCandidateName(interview)}
      action={submission.ai_score != null && <ScoreBadge score={submission.ai_score} suffix=" match" />}
    >
      <ContactLines email={candidate.user?.email} phone={candidate.phone} />
      <IconLine icon={MapPin}>{candidate.location}</IconLine>
      <IconLine icon={Briefcase}>
        {candidate.experience_years != null && `${formatYears(candidate.experience_years)} of experience`}
      </IconLine>
      {seesPay && (
        <FactGrid columns={2}>
          <Fact label="Current Salary">{formatCompactCurrency(candidate.current_salary)}</Fact>
          <Fact label="Expected Salary">
            {formatCompactCurrency(candidate.expected_salary, candidate.salary_currency)}
          </Fact>
        </FactGrid>
      )}
      <ProfileLinks
        linkedin={candidate.linkedin_url}
        portfolio={candidate.portfolio_url}
        resumeKey={candidate.resume_url}
      />
      <SkillsFact label="Skills" skills={candidate.skills} />
      <TextFact label="Cover Letter" text={submission.cover_letter} />
      {isColleague && (
        <Button asChild variant="link" className="h-auto px-0">
          <Link to={`/dashboard/candidates/${candidate.id}`}>View Full Profile</Link>
        </Button>
      )}
    </IconCard>
  );
};

export const InterviewClientTab = ({ interview }: { interview: Interview }) => {
  const { client, clientContact } = interview.submission?.job ?? {};
  return (
    <IconCard icon={Building2} title={client?.name ?? "Client"}>
      {client ? (
        <ContactLines email={client.primary_email} phone={client.primary_phone} />
      ) : (
        <p className="text-muted-foreground">No client linked to this job yet.</p>
      )}
      {clientContact && (
        <div className="space-y-2 border-t pt-3">
          <Fact label="Client Contact">{[clientContact.name, clientContact.title].filter(Boolean).join(", ")}</Fact>
          <ContactLines email={clientContact.email} phone={clientContact.phone} />
        </div>
      )}
    </IconCard>
  );
};
