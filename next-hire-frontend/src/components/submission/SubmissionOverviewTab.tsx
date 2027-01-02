import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  Briefcase,
  Building2,
  CheckSquare,
  Banknote,
  Mail,
  User,
  MapPin,
  Phone,
  Target,
  Users,
} from "lucide-react";
import { EmailComposer } from "@/components/email/EmailComposer";
import { Fact, FactGrid, IconLine } from "@/components/shared/Facts";
import { IconCard } from "@/components/shared/IconCard";
import { JobSkillLists } from "@/components/jobs/JobFacts";
import { ContactLines, ProfileLinks, SkillsFact, TextFact } from "@/components/shared/PersonFacts";
import { EditableFields } from "@/components/shared/RecordEdit";
import { StatCardGrid } from "@/components/shared/StatCard";
import { ScoreBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { formatCompactCurrency, formatDateTime, formatDay, formatPay, formatYears } from "@/lib/format";
import type { RecordEdit } from "@/hooks/useRecordEdit";
import { SUBMISSION_NAMES } from "@/lib/submissionFields";
import { getMatchLevelLabel, type summarizeSkillMatrix } from "@/lib/skillMatching";
import { getStatusLabel, humanize } from "@/lib/status";
import type { Submission } from "@/services/submissionService";
import { describeSubmitter } from "./submissionView";
import { useAccess } from "@/hooks/useAccess";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const JobCard = ({ submission: { job, job_id } }: { submission: Submission }) => (
  <IconCard icon={Briefcase} title="Job">
    <IconLine icon={Building2}>{job?.company_name}</IconLine>
    <IconLine icon={MapPin}>{job?.location}</IconLine>
    <IconLine icon={Banknote}>{job ? formatPay(job) : null}</IconLine>
    {job && <JobSkillLists job={job} />}
    <TextFact label="Description" text={job?.description} />
    <Button asChild variant="link" className="h-auto px-0">
      <Link to={`/dashboard/jobs/${job_id}`}>View Job Details</Link>
    </Button>
  </IconCard>
);

const CandidateCard = ({ submission, canManage }: { submission: Submission; canManage: boolean }) => {
  const { candidate, ai_score } = submission;
  const email = candidate?.user?.email;
  const [isWriting, setIsWriting] = useState(false);
  return (
    <IconCard icon={User} title="Candidate">
      <ContactLines email={email} phone={candidate?.phone} />
      <IconLine icon={MapPin}>{candidate?.location}</IconLine>
      <IconLine icon={Briefcase}>
        {candidate?.experience_years != null && `${formatYears(candidate.experience_years)} of experience`}
      </IconLine>
      {ai_score != null && (
        <div className="flex items-center gap-2 text-muted-foreground">
          <ScoreBadge score={ai_score} />
          {getMatchLevelLabel(ai_score)} match
        </div>
      )}
      <ProfileLinks linkedin={candidate?.linkedin_url} portfolio={candidate?.portfolio_url} />
      <SkillsFact label="Skills" skills={candidate?.skills} />
      <TextFact label="Bio" text={candidate?.bio} />
      {canManage && (
        <>
          <div className="flex items-center gap-2">
            {email && (
              <Button size="sm" variant="outline" onClick={() => setIsWriting(true)}>
                <Mail />
                Email
              </Button>
            )}
            {candidate?.phone && (
              <Button asChild size="sm" variant="outline">
                <a href={`tel:${candidate.phone}`}>
                  <Phone />
                  Call
                </a>
              </Button>
            )}
          </div>
          <Button asChild variant="link" className="h-auto px-0">
            <Link to={`/dashboard/candidates/${submission.candidate_id}`}>View Full Profile</Link>
          </Button>
        </>
      )}
      {isWriting && (
        <EmailComposer
          candidateId={submission.candidate_id}
          submissionId={submission.id}
          onClose={() => setIsWriting(false)}
        />
      )}
    </IconCard>
  );
};

const ClientCard = ({ job }: { job: Submission["job"] }) => {
  if (!job?.client) return null;
  const { client, clientContact } = job;
  return (
    <IconCard icon={Users} title="Client">
      <p className="font-semibold text-foreground">{client.name}</p>
      <FactGrid>
        <Fact label="Industry">{client.industry}</Fact>
        <Fact label="Company Size" className="capitalize">
          {client.company_size}
        </Fact>
        <Fact label="Relationship">{client.status && getStatusLabel("partner", client.status)}</Fact>
        <Fact label="Primary Contact">
          {clientContact && [clientContact.name, clientContact.title].filter(Boolean).join(", ")}
        </Fact>
      </FactGrid>
    </IconCard>
  );
};

interface SubmissionOverviewTabProps {
  edit: RecordEdit;
  submission: Submission;
  skills: ReturnType<typeof summarizeSkillMatrix>;
  canManage: boolean;
  openTaskCount: number;
}

/** The job, the candidate, the client and what was sent in. */
export const SubmissionOverviewTab = ({
  submission,
  edit,
  skills,
  canManage,
  openTaskCount,
}: SubmissionOverviewTabProps) => {
  const { seesPay } = useAccess();
  const { submitter } = submission;
  const daysActive = Math.max(0, Math.round((Date.now() - new Date(submission.submitted_at).getTime()) / MS_PER_DAY));
  return (
    <div className="space-y-6">
      <StatCardGrid
        cards={[
          { title: "Days Active", value: daysActive, icon: Activity, tone: "blue" },
          {
            title: "Skills Matched",
            value: `${skills.matchedCount}/${skills.totalSkills}`,
            icon: Target,
            tone: "green",
          },
          ...(canManage
            ? [{ title: "Open Tasks", value: openTaskCount, icon: CheckSquare, tone: "purple" as const }]
            : []),
        ]}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <JobCard submission={submission} />
        <CandidateCard submission={submission} canManage={canManage} />
      </div>
      <ClientCard job={submission.job} />
      <IconCard icon={CheckSquare} title="Application Details">
        <EditableFields edit={edit} names={SUBMISSION_NAMES}>
          <FactGrid>
            <Fact label="Submitted">{formatDateTime(submission.submitted_at)}</Fact>
            {seesPay && (
              <Fact label="Expected Salary">
                {formatCompactCurrency(submission.expected_salary, submission.job?.salary_currency)}
              </Fact>
            )}
            {submission.availability_date && (
              <Fact label="Availability">{formatDay(submission.availability_date)}</Fact>
            )}
            <Fact label="Submitted By">
              {submitter && `${describeSubmitter(submitter)} (${humanize(submitter.role)})`}
            </Fact>
          </FactGrid>
          <TextFact label="Cover Letter" text={submission.cover_letter} />
        </EditableFields>
      </IconCard>
    </div>
  );
};
