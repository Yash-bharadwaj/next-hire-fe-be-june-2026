import { Briefcase, Building2, Clock, Banknote, MapPin } from "lucide-react";
import { IconLine } from "@/components/shared/Facts";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import type { SalaryPeriod } from "@/services/recruiterService";
import { formatExperienceRange, formatSalary, formatTimeAgo } from "@/lib/format";

const SKILLS_SHOWN = 5;

interface JobFactsProps {
  job: {
    company_name: string;
    location?: string;
    salary_min?: number;
    salary_max?: number;
    salary_currency: string;
    salary_period?: SalaryPeriod;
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
    <IconLine icon={Banknote}>{(job.salary_min || job.salary_max) && formatSalary(job)}</IconLine>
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

interface JobSkillListsProps {
  job: { required_skills?: string[]; preferred_skills?: string[] };
}

/** All skills of a job: those it can't be done without, and those that are good to have. */
export const JobSkillLists = ({ job }: JobSkillListsProps) => {
  const lists = [
    { label: "Primary Skills", skills: job.required_skills, tone: "green" },
    { label: "Secondary Skills", skills: job.preferred_skills, tone: "blue" },
  ] as const;
  return lists.map(
    ({ label, skills, tone }) =>
      !!skills?.length && (
        <div key={label}>
          <h4 className="mb-2 font-medium text-foreground">{label}</h4>
          <div className="flex flex-wrap gap-2">
            {skills.map((skill) => (
              <ToneBadge key={skill} tone={tone}>
                {skill}
              </ToneBadge>
            ))}
          </div>
        </div>
      ),
  );
};
