import { Briefcase, Building2, Clock, DollarSign, MapPin } from "lucide-react";
import { IconLine } from "@/components/shared/Facts";
import { Badge } from "@/components/ui/badge";
import { formatExperienceRange, formatSalaryRange, formatTimeAgo } from "@/lib/format";

const SKILLS_SHOWN = 5;

interface JobFactsProps {
  job: {
    company_name: string;
    location?: string;
    salary_min?: number;
    salary_max?: number;
    salary_currency: string;
    experience_min?: number;
    experience_max?: number;
    created_at: string;
  };
}

/** Company, place, pay, experience and age of a job, on one line where it fits. */
export const JobFacts = ({ job }: JobFactsProps) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
    <IconLine icon={Building2}>{job.company_name}</IconLine>
    <IconLine icon={MapPin}>{job.location}</IconLine>
    <IconLine icon={DollarSign}>
      {(job.salary_min || job.salary_max) && formatSalaryRange(job.salary_min, job.salary_max, job.salary_currency)}
    </IconLine>
    <IconLine icon={Briefcase}>{formatExperienceRange(job.experience_min, job.experience_max)}</IconLine>
    <IconLine icon={Clock}>{formatTimeAgo(job.created_at)}</IconLine>
  </div>
);

export const JobSkills = ({ skills }: { skills?: string[] }) =>
  !skills?.length ? null : (
    <div className="flex flex-wrap gap-1">
      {skills.slice(0, SKILLS_SHOWN).map((skill) => (
        <Badge key={skill} variant="outline">
          {skill}
        </Badge>
      ))}
      {skills.length > SKILLS_SHOWN && <Badge variant="outline">+{skills.length - SKILLS_SHOWN} more</Badge>}
    </div>
  );
