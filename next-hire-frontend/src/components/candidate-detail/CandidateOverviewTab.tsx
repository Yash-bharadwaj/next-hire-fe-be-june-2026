import { IconLine } from "@/components/shared/Facts";
import { Linkedin, Mail, MapPin, Phone } from "lucide-react";
import { ExpandableBadgeList } from "@/components/ExpandableBadgeList";
import { ExpandableText } from "@/components/ExpandableText";
import { SectionCard } from "@/components/shared/SectionCard";
import { formatMonth } from "@/lib/format";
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

export const CandidateOverviewTab = ({ candidate }: { candidate: CandidateProfile }) => {
  const contacts = [
    { icon: Mail, value: candidate.user?.email ?? candidate.email },
    { icon: Phone, value: candidate.phone },
    { icon: MapPin, value: candidate.location },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Professional Summary">
          {candidate.bio ? (
            <ExpandableText text={candidate.bio} maxLength={280} className="leading-relaxed text-foreground/80" />
          ) : (
            <p className="text-sm text-muted-foreground">No summary yet</p>
          )}
        </SectionCard>

        <SectionCard title="Contact Information" tone="blue" contentClassName="space-y-3">
          {contacts.map(({ icon, value }, index) => (
            <IconLine key={index} icon={icon}>
              {value}
            </IconLine>
          ))}
          {candidate.linkedin_url && (
            <IconLine icon={Linkedin}>
              <a
                href={candidate.linkedin_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:underline"
              >
                LinkedIn Profile
              </a>
            </IconLine>
          )}
        </SectionCard>
      </div>

      <SectionCard title="Skills & Expertise" tone="purple">
        {candidate.skills?.length ? (
          <ExpandableBadgeList
            items={candidate.skills}
            initialCount={10}
            badgeClassName="bg-gradient-to-r from-green-500 to-green-600 text-white shadow-md"
          />
        ) : (
          <p className="text-sm text-muted-foreground">No skills yet</p>
        )}
      </SectionCard>

      {!!candidate.education?.length && (
        <SectionCard title="Education" tone="blue" contentClassName="space-y-4">
          {candidate.education.map(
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
        </SectionCard>
      )}

      {!!candidate.experiences?.length && (
        <SectionCard title="Work History" tone="orange" contentClassName="space-y-4">
          {candidate.experiences.map((experience) => (
            <div key={experience.id} className="border-l-4 border-green-500 pl-4">
              <h4 className="font-semibold text-foreground">{experience.job_title}</h4>
              <p className="text-sm text-muted-foreground">
                {experience.company_name} • {formatMonth(experience.start_date)} –{" "}
                {experience.end_date ? formatMonth(experience.end_date) : "Present"}{" "}
                <span className="text-muted-foreground">({formatDuration(experience)})</span>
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
        </SectionCard>
      )}
    </div>
  );
};
