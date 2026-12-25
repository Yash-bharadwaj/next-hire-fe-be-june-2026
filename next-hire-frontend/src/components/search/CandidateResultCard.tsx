import { Bot, Briefcase, Clock, Banknote, GraduationCap, Info, Mail, MapPin, Phone, Star } from "lucide-react";
import { Link } from "react-router-dom";
import { ExpandableBadgeList } from "@/components/ExpandableBadgeList";
import { IconLine } from "@/components/shared/Facts";
import { ScoreBadge } from "@/components/shared/StatusBadge";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatCompactCurrency, formatFullName, formatYears } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import type { CandidateProfile } from "@/services/candidateSearchService";

const describeCandidate = (candidate: CandidateProfile) => {
  const latestJob = candidate.experiences?.[0];
  const latestEducation = candidate.education?.[0];
  return {
    name: formatFullName(candidate),
    role: [latestJob?.job_title, latestJob?.company_name].filter(Boolean).join(" · ") || candidate.bio || "",
    email: candidate.user?.email || candidate.email,
    experience: candidate.experience_years == null ? null : formatYears(candidate.experience_years),
    salary: formatCompactCurrency(candidate.expected_salary, candidate.salary_currency),
    availability: getStatusLabel("availability", candidate.availability_status),
    education: [latestEducation?.degree, latestEducation?.field_of_study].filter(Boolean).join(" in "),
    skills: candidate.candidateSkills?.length
      ? candidate.candidateSkills.map((skill) => skill.skill_name)
      : (candidate.skills ?? []),
  };
};

const ContactButton = ({ email }: { email: string }) => (
  <Button size="sm" asChild>
    <a href={`mailto:${email}`}>Contact</a>
  </Button>
);

/** One candidate among search results, with the match score after an AI search. */
export const CandidateResultCard = ({ candidate, onView }: { candidate: CandidateProfile; onView: () => void }) => {
  const { name, role, email, experience, salary, availability, skills } = describeCandidate(candidate);

  return (
    <Card className="group transition-shadow hover:shadow-md">
      <CardContent className="flex h-full flex-col p-5">
        <div className="flex items-start gap-3">
          <UserAvatar name={name} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-base font-semibold text-foreground transition-colors group-hover:text-blue-700">
                {name}
              </h3>
              {typeof candidate.matchScore === "number" && (
                <ScoreBadge score={candidate.matchScore} className="shrink-0">
                  <Star className="mr-1 size-4" />
                </ScoreBadge>
              )}
              {candidate.matchReasoning && (
                <Tooltip>
                  <TooltipTrigger
                    aria-label="Why this candidate matches"
                    className="shrink-0 text-blue-500 hover:text-blue-700"
                  >
                    <Info className="size-4" />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">
                    <div className="flex items-start gap-2">
                      <Bot className="mt-0.5 size-4 shrink-0 text-blue-400" />
                      <span>{candidate.matchReasoning}</span>
                    </div>
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
            <p className="truncate text-sm text-muted-foreground">{role}</p>
          </div>
        </div>

        <div className="mb-3 mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
          <IconLine icon={MapPin}>{candidate.location}</IconLine>
          <IconLine icon={Briefcase}>{experience}</IconLine>
          <IconLine icon={Banknote}>{salary}</IconLine>
          <IconLine icon={Clock}>{availability}</IconLine>
        </div>
        <ExpandableBadgeList
          items={skills}
          initialCount={6}
          badgeVariant="outline"
          badgeClassName="text-xs font-normal"
        />

        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
            <IconLine icon={Mail}>{email}</IconLine>
            <div className="ml-auto flex shrink-0 gap-2">
              <Button size="sm" variant="outline" onClick={onView}>
                View
              </Button>
              {email && <ContactButton email={email} />}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

/** A quick look at a candidate without leaving the results. */
export const CandidatePreviewDialog = ({
  candidate,
  onClose,
}: {
  candidate: CandidateProfile;
  onClose: () => void;
}) => {
  const { name, role, email, experience, salary, availability, education, skills } = describeCandidate(candidate);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <UserAvatar name={name} size="md" />
            {name}
          </DialogTitle>
          <DialogDescription>{role || "Candidate"}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <IconLine icon={MapPin}>{candidate.location}</IconLine>
          <IconLine icon={Briefcase}>{experience && `${experience} experience`}</IconLine>
          <IconLine icon={Banknote}>{salary && `${salary} expected`}</IconLine>
          <IconLine icon={GraduationCap}>{education}</IconLine>
          <IconLine icon={Clock}>{availability}</IconLine>
          <IconLine icon={Mail}>{email}</IconLine>
          <IconLine icon={Phone}>{candidate.phone}</IconLine>
          <ExpandableBadgeList items={skills} initialCount={12} badgeVariant="outline" badgeClassName="text-xs" />
        </div>
        <DialogFooter>
          <Button size="sm" variant="outline" asChild>
            <Link to={`/dashboard/candidates/${candidate.id}`}>Full Profile</Link>
          </Button>
          {email && <ContactButton email={email} />}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
