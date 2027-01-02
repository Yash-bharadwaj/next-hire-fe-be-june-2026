import { Fact, FactGrid, IconLine } from "@/components/shared/Facts";
import { Globe, Linkedin, Mail, MapPin, Phone } from "lucide-react";
import { ExpandableBadgeList } from "@/components/ExpandableBadgeList";
import { ExpandableText } from "@/components/ExpandableText";
import { EditableFields, EditableRows } from "@/components/shared/RecordEdit";
import { StarRating } from "@/components/shared/StarRating";
import { SectionCard } from "@/components/shared/SectionCard";
import type { RecordEdit } from "@/hooks/useRecordEdit";
import { CONTACT_NAMES, SKILL_LEVELS, skillsOf, WORK_NAMES } from "@/lib/candidateFields";
import { formatCompactCurrency, formatMonth, formatYears } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import type { CandidateProfile } from "@/services/candidateSearchService";

type Experience = NonNullable<CandidateProfile["experiences"]>[number];

/** How long someone had a job. Counts the first and the last month: March to May is "3 mos". */
const formatDuration = ({ start_date, end_date }: Experience) => {
  const start = new Date(start_date);
  const end = end_date ? new Date(end_date) : new Date();
  const months =
    Math.max(0, (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth()) + 1;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years && `${years} yr${years > 1 ? "s" : ""}`, rest && `${rest} mo${rest > 1 ? "s" : ""}`]
    .filter(Boolean)
    .join(" ");
};

const None = ({ children }: { children: string }) => <p className="text-sm text-muted-foreground">{children}</p>;

const SkillBadges = ({ title, skills }: { title?: string; skills: ReturnType<typeof skillsOf> }) =>
  skills.length > 0 && (
    <div className="space-y-2">
      {title && <h4 className="text-sm font-medium text-muted-foreground">{title}</h4>}
      <ExpandableBadgeList
        items={skills.map(({ skill_name, proficiency_level, years_of_experience }) =>
          [
            skill_name,
            [
              // Nearly everyone has this one, as it is what a skill from a resume starts with.
              proficiency_level && proficiency_level !== "intermediate" && SKILL_LEVELS[proficiency_level],
              years_of_experience && formatYears(years_of_experience),
            ]
              .filter(Boolean)
              .join(", "),
          ]
            .filter(Boolean)
            .join(" · "),
        )}
        initialCount={10}
        badgeClassName="bg-gradient-to-r from-green-500 to-green-600 text-white shadow-md"
      />
    </div>
  );

export const CandidateOverviewTab = ({ candidate, edit }: { candidate: CandidateProfile; edit: RecordEdit }) => {
  const contacts = [
    { icon: Mail, value: candidate.user?.email ?? candidate.email },
    { icon: Phone, value: candidate.phone },
    { icon: MapPin, value: candidate.location },
  ];
  const links = [
    { icon: Linkedin, label: "LinkedIn Profile", url: candidate.linkedin_url },
    { icon: Globe, label: "Portfolio", url: candidate.portfolio_url },
  ];
  const skills = skillsOf(candidate);
  const primary = skills.filter(({ is_primary }) => is_primary);
  const pay = (amount?: number) => (amount ? formatCompactCurrency(amount, candidate.salary_currency) : "");

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Professional Summary">
          <EditableFields edit={edit} names={["bio"]}>
            {candidate.bio ? (
              <ExpandableText text={candidate.bio} maxLength={280} className="leading-relaxed text-foreground/80" />
            ) : (
              <None>No summary yet</None>
            )}
          </EditableFields>
        </SectionCard>

        <SectionCard title="Contact Information" tone="blue" contentClassName="space-y-3">
          <EditableFields edit={edit} names={CONTACT_NAMES}>
            {contacts.map(({ icon, value }, index) => (
              <IconLine key={index} icon={icon}>
                {value}
              </IconLine>
            ))}
            {links.map(
              ({ icon, label, url }) =>
                url && (
                  <IconLine key={label} icon={icon}>
                    <a href={url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                      {label}
                    </a>
                  </IconLine>
                ),
            )}
          </EditableFields>
        </SectionCard>
      </div>

      <SectionCard title="Availability & Pay" tone="orange">
        <EditableFields edit={edit} names={WORK_NAMES}>
          <FactGrid>
            <Fact label="Availability">{getStatusLabel("availability", candidate.availability_status)}</Fact>
            <Fact label="Years of Experience">{formatYears(candidate.experience_years)}</Fact>
            <Fact label="Rating">{candidate.rating && <StarRating value={Number(candidate.rating)} />}</Fact>
            <Fact label="Current Salary">{pay(candidate.current_salary)}</Fact>
            <Fact label="Expected Salary">{pay(candidate.expected_salary)}</Fact>
          </FactGrid>
        </EditableFields>
      </SectionCard>

      <SectionCard title="Skills & Expertise" tone="purple">
        <EditableRows edit={edit} name="candidateSkills">
          <div className="space-y-4">
            <SkillBadges title="Primary Skills" skills={primary} />
            <SkillBadges
              title={primary.length > 0 ? "Secondary Skills" : undefined}
              skills={skills.filter(({ is_primary }) => !is_primary)}
            />
            {skills.length === 0 && <None>No skills yet</None>}
          </div>
        </EditableRows>
      </SectionCard>

      <SectionCard title="Education" tone="blue">
        <EditableRows edit={edit} name="education">
          <div className="space-y-4">
            {!candidate.education?.length && <None>No education yet</None>}
            {candidate.education?.map(
              ({ id, degree, field_of_study, institution_name, start_date, end_date, is_current, grade }) => {
                const until = is_current ? "Present" : end_date && formatMonth(end_date);
                return (
                  <div key={id} className="border-l-4 border-blue-500 pl-4">
                    <h4 className="font-semibold text-foreground">
                      {[degree, field_of_study].filter(Boolean).join(", ")}
                    </h4>
                    <p className="text-sm text-muted-foreground">
                      {[
                        institution_name,
                        [start_date && formatMonth(start_date), until].filter(Boolean).join(" – "),
                        grade && `Grade: ${grade}`,
                      ]
                        .filter(Boolean)
                        .join(" • ")}
                    </p>
                  </div>
                );
              },
            )}
          </div>
        </EditableRows>
      </SectionCard>

      <SectionCard title="Work History" tone="orange">
        <EditableRows edit={edit} name="experiences">
          <div className="space-y-4">
            {!candidate.experiences?.length && <None>No work history yet</None>}
            {candidate.experiences?.map((experience) => (
              <div key={experience.id} className="border-l-4 border-green-500 pl-4">
                <h4 className="font-semibold text-foreground">{experience.job_title}</h4>
                <p className="text-sm text-muted-foreground">
                  {[experience.company_name, experience.location].filter(Boolean).join(", ")} •{" "}
                  {formatMonth(experience.start_date)} –{" "}
                  {experience.end_date ? formatMonth(experience.end_date) : "Present"} ({formatDuration(experience)})
                </p>
                {experience.description && (
                  <ExpandableText
                    text={experience.description}
                    maxLength={220}
                    className="mt-1 text-sm text-foreground/80"
                  />
                )}
              </div>
            ))}
          </div>
        </EditableRows>
      </SectionCard>
    </div>
  );
};
