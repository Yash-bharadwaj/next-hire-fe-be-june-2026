import type { Candidate, Job } from "../../models";
import type { CandidateAttributes } from "../../models/Candidate";

/** What the AI reads of a candidate, as a record or as plain data. */
export type CandidateProfile = Partial<CandidateAttributes> &
  Pick<Candidate, "candidateSkills" | "experiences" | "education">;

const sentences = (parts: (string | null | undefined | false)[]) =>
  parts.filter((part): part is string => !!part && part.trim().length > 0).join(". ");

/** Skills kept as records, or the plain list of older profiles. */
export const skillNamesOf = (candidate?: CandidateProfile | null): string[] =>
  candidate?.candidateSkills?.length
    ? candidate.candidateSkills.map((skill) => skill.skill_name)
    : candidate?.skills || [];

/**
 * What someone can do, in a few sentences. Never with their name, which says
 * nothing about that and can make a judgement unfair. Where they live only
 * counts when someone looks for people in a place.
 */
export const aboutCandidate = (profile: CandidateProfile, { withPlace = false } = {}): string => {
  const skills = skillNamesOf(profile);
  const jobs = (profile.experiences ?? []).map(({ job_title, company_name }) =>
    [job_title, company_name].filter(Boolean).join(" at "),
  );
  const studies = (profile.education ?? []).map(({ degree, field_of_study }) =>
    [degree, field_of_study].filter(Boolean).join(" in "),
  );
  return sentences([
    jobs.filter(Boolean).join(", "),
    !!profile.experience_years && `${profile.experience_years} years of professional experience`,
    profile.bio,
    skills.length > 0 && `Skills: ${skills.join(", ")}`,
    studies.filter(Boolean).join(", "),
    withPlace && profile.location,
  ]);
};

export const aboutJob = (job: Job): string =>
  sentences([
    job.title,
    job.company_name,
    job.location,
    job.description,
    (job.required_skills || []).join(", "),
    (job.preferred_skills || []).join(", "),
  ]);
