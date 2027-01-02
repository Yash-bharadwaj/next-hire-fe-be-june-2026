import {
  Briefcase,
  Building2,
  CalendarDays,
  Banknote,
  FileText,
  Layers,
  MapPin,
  TrendingUp,
  User,
  UserCheck,
  XCircle,
} from "lucide-react";
import { Fact, FactGrid, IconLine } from "@/components/shared/Facts";
import { IconCard } from "@/components/shared/IconCard";
import { ContactLines, ProfileLinks, SkillsFact } from "@/components/shared/PersonFacts";
import { EditableFields } from "@/components/shared/RecordEdit";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { formatDate, formatDay, formatPay, formatPersonName, formatYears } from "@/lib/format";
import type { RecordEdit } from "@/hooks/useRecordEdit";
import { DETAIL_NAMES, TERMS_NAMES } from "@/lib/placementFields";
import { getStatusLabel } from "@/lib/status";
import type { Placement } from "@/services/placementService";
import { formatMoney, getCandidateName } from "./placementReports";
import { useAccess } from "@/hooks/useAccess";

interface PlacementOverviewProps {
  placement: Placement;
  edit: RecordEdit;
}

const CandidateCard = ({ placement }: { placement: Placement }) => {
  const { candidate } = placement;
  const name = getCandidateName(placement);
  return (
    <IconCard icon={User} title="Candidate">
      <div className="flex items-center gap-3">
        <UserAvatar name={name} />
        <div>
          <p className="font-semibold text-foreground">{name}</p>
          <p className="text-xs tabular-nums text-muted-foreground">{candidate?.candidate_id}</p>
        </div>
      </div>
      <ContactLines email={candidate?.user?.email} phone={candidate?.phone} />
      <IconLine icon={MapPin}>{candidate?.location}</IconLine>
      <IconLine icon={TrendingUp}>
        {candidate?.experience_years != null && `${formatYears(candidate.experience_years)} of experience`}
      </IconLine>
      <SkillsFact label="Skills" skills={candidate?.skills} />
      <ProfileLinks
        linkedin={candidate?.linkedin_url}
        portfolio={candidate?.portfolio_url}
        resumeKey={candidate?.resume_url}
      />
    </IconCard>
  );
};

const JobCard = ({ job }: { job: Placement["job"] }) => (
  <IconCard icon={Briefcase} title="Job">
    <div>
      <p className="font-semibold text-foreground">{job?.title}</p>
      <p className="text-muted-foreground">{job?.company_name}</p>
    </div>
    <IconLine icon={FileText}>{job?.job_id}</IconLine>
    <IconLine icon={MapPin}>{job?.location}</IconLine>
    <IconLine icon={Layers}>{job?.job_type && getStatusLabel("jobType", job.job_type)}</IconLine>
    <IconLine icon={Banknote}>{job && formatPay(job)}</IconLine>
    <IconLine icon={Building2}>{job?.client && `Client: ${job.client.name}`}</IconLine>
    <IconLine icon={User}>
      {job?.clientContact && `Contact: ${[job.clientContact.name, job.clientContact.title].filter(Boolean).join(", ")}`}
    </IconLine>
  </IconCard>
);

const TermsCard = ({ placement, edit }: PlacementOverviewProps) => {
  const { seesPay } = useAccess();
  const money = (amount?: number | null) => formatMoney(amount, placement.salary_currency);
  return (
    <IconCard icon={Banknote} title="Placement Terms">
      <EditableFields edit={edit} names={TERMS_NAMES}>
        <FactGrid columns={2}>
          {seesPay && (
            <>
              <Fact label="Salary / Rate">{money(placement.salary)}</Fact>
              <Fact label="Billing Rate">
                {placement.billing_rate != null && `${money(placement.billing_rate)}/hr`}
              </Fact>
            </>
          )}
          <Fact label="Employment Type">{placement.employment_type}</Fact>
          <Fact label="Placement Type">{getStatusLabel("placementType", placement.placement_type)}</Fact>
          <Fact label="Start Date">{formatDay(placement.start_date)}</Fact>
          <Fact label="End Date">{placement.end_date && formatDay(placement.end_date)}</Fact>
          <Fact label="Location">{placement.location}</Fact>
          <Fact label="Work Arrangement">{getStatusLabel("workArrangement", placement.work_arrangement)}</Fact>
        </FactGrid>
      </EditableFields>
    </IconCard>
  );
};

const DetailsCard = ({ placement, edit }: PlacementOverviewProps) => (
  <IconCard icon={UserCheck} title="Details & Recruiter">
    <EditableFields edit={edit} names={DETAIL_NAMES}>
      <FactGrid columns={2}>
        <Fact label="Placement ID">{placement.placement_id}</Fact>
        <Fact label="Status">
          <StatusBadge kind="placement" value={placement.status} />
        </Fact>
        <Fact label="Onboarding">{getStatusLabel("onboarding", placement.onboarding_status)}</Fact>
        <Fact label="Department">{placement.department}</Fact>
        <Fact label="Reporting Manager">{placement.reporting_manager}</Fact>
        <Fact label="Recruiter">{formatPersonName(placement.recruiter)}</Fact>
        <Fact label="Recruiter Email">{placement.recruiter?.email}</Fact>
        <Fact label="Performance Rating">
          {placement.performance_rating != null && `${placement.performance_rating} / 5`}
        </Fact>
        <Fact label="Vendor">{placement.vendor?.email}</Fact>
        <Fact label="Created">{formatDate(placement.created_at)}</Fact>
      </FactGrid>
      {placement.notes && (
        <Fact label="Notes">
          <span className="whitespace-pre-wrap">{placement.notes}</span>
        </Fact>
      )}
    </EditableFields>
  </IconCard>
);

const ContractTimeline = ({ start_date, end_date }: Placement) => {
  const start = new Date(start_date).getTime();
  const end = end_date ? new Date(end_date).getTime() : 0;
  const elapsed = end > start ? Math.round(Math.min(1, Math.max(0, (Date.now() - start) / (end - start))) * 100) : 0;
  return (
    <IconCard icon={CalendarDays} title="Contract Timeline">
      {end_date ? (
        <div className="space-y-2 text-xs text-muted-foreground">
          <div className="flex justify-between">
            <span>{formatDay(start_date)}</span>
            <span>{formatDay(end_date)}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-green-500" style={{ width: `${elapsed}%` }} />
          </div>
          <p>{elapsed}% elapsed</p>
        </div>
      ) : (
        <p className="text-muted-foreground">Ongoing since {formatDay(start_date)}, no end date set.</p>
      )}
    </IconCard>
  );
};

export const PlacementOverviewTab = ({ placement, edit }: PlacementOverviewProps) => (
  <div className="space-y-4">
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <CandidateCard placement={placement} />
      <JobCard job={placement.job} />
      <TermsCard placement={placement} edit={edit} />
      <DetailsCard placement={placement} edit={edit} />
    </div>
    <ContractTimeline {...placement} />
    {placement.termination_reason && (
      <IconCard icon={XCircle} title="Termination">
        <p className="whitespace-pre-wrap text-red-700">{placement.termination_reason}</p>
        {placement.termination_date && (
          <p className="text-xs text-muted-foreground">Terminated on {formatDate(placement.termination_date)}</p>
        )}
      </IconCard>
    )}
  </div>
);
