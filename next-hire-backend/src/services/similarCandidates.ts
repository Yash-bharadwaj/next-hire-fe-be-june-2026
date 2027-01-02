import { Op } from "sequelize";
import type { ParsedResume } from "../ai/work/resumes";
import { Candidate, Experience, User } from "../models";
import { findableCandidates } from "../utils/findableCandidates";
import { containing } from "../utils/searchOperators";

/*
 * Whether somebody from a resume may be here already. It compares what the
 * resume says with the candidates that the team finds, so it costs nothing and
 * also works without AI search. A person decides what to do about it.
 */

export interface SimilarCandidate {
  id: string;
  candidate_id?: string;
  name: string;
  email: string | null;
  location?: string;
  /** 0 to 100 */
  score: number;
  /** What is the same, in words. */
  reasons: string[];
}

const LIKELY = 60;
const MOST_SHOWN = 5;
const MOST_COMPARED = 1000;

const wordsOf = (text: string | null | undefined) =>
  (text ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
/** The end of a number, as people write the country in front of it or not. */
const phoneEnd = (phone: string | null | undefined) => {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 8 ? digits.slice(-10) : undefined;
};
const profileName = (url: string | null | undefined) =>
  /linkedin\.com\/in\/([^/?#]+)/i.exec(url ?? "")?.[1].toLowerCase();

/** The share of the shorter list that is in the other one too. */
const overlap = (one: string[], other: string[]) => {
  const [few, many] = one.length < other.length ? [one, other] : [other, one];
  const known = new Set(many);
  return few.length ? few.filter((word) => known.has(word)).length / few.length : 0;
};

type Known = Candidate & { user?: User; experiences?: Experience[] };

const compare = (resume: ParsedResume, candidate: Known): { score: number; reasons: string[] } => {
  const reasons: string[] = [];
  const isSame = (one?: string, other?: string) => !!one && one === other;
  let certain = 0;
  const email = candidate.user?.email?.toLowerCase();
  if (isSame(resume.email?.toLowerCase(), email)) {
    certain = 100;
    reasons.push("Same email address");
  }
  if (isSame(profileName(resume.linkedin_url), profileName(candidate.linkedin_url))) {
    certain = Math.max(certain, 97);
    reasons.push("Same LinkedIn profile");
  }
  if (isSame(phoneEnd(resume.phone), phoneEnd(candidate.phone))) {
    certain = Math.max(certain, 95);
    reasons.push("Same phone number");
  }

  const [name, known] = [wordsOf(resume.name), wordsOf(`${candidate.first_name} ${candidate.last_name ?? ""}`)];
  // One first name in common is nothing special.
  const shared = Math.min(name.length, known.length) > 1 || name.join() === known.join() ? overlap(name, known) : 0;
  let score = Math.round(shared * 50);
  if (shared === 1) reasons.push("Same name");
  else if (shared >= 0.5) reasons.push("Similar name");

  const skills = overlap(
    resume.skills.map((skill) => skill.name.trim().toLowerCase()),
    (candidate.skills ?? []).map((skill) => skill.trim().toLowerCase()),
  );
  score += Math.round(skills * 25);
  if (skills >= 0.5) reasons.push(`${Math.round(skills * 100)}% of the skills in common`);

  const employers = overlap(
    resume.experience.flatMap(({ employer }) => wordsOf(employer).join(" ") || []),
    (candidate.experiences ?? []).flatMap(({ company_name }) => wordsOf(company_name).join(" ") || []),
  );
  score += Math.round(employers * 20);
  if (employers > 0) reasons.push("Worked for the same company");

  const [place] = wordsOf(resume.location);
  if (isSame(place, wordsOf(candidate.location)[0])) {
    score += 5;
    reasons.push("Same location");
  }
  // Without a name in common, the same skills make a colleague, not the same person.
  return { score: Math.max(certain, shared >= 0.5 ? score : 0), reasons };
};

/** The candidates who may be the person of this resume, the most likely first. */
export const findSimilarCandidates = async (resume: ParsedResume): Promise<SimilarCandidate[]> => {
  const phone = phoneEnd(resume.phone);
  const profile = profileName(resume.linkedin_url);
  const names = wordsOf(resume.name).filter((word) => word.length > 1);
  const clues = [
    ...(resume.email ? [{ "$user.email$": resume.email }] : []),
    ...names.flatMap((word) => [{ first_name: containing(word) }, { last_name: containing(word) }]),
    // The last four digits stand together in nearly every way to write a number.
    ...(phone ? [{ phone: containing(phone.slice(-4)) }] : []),
    ...(profile ? [{ linkedin_url: containing(profile) }] : []),
  ];
  if (clues.length === 0) return [];
  const candidates = (await Candidate.findAll({
    where: { [Op.and]: [findableCandidates(), { [Op.or]: clues }] },
    attributes: ["id", "candidate_id", "first_name", "last_name", "phone", "location", "skills", "linkedin_url"],
    include: [
      { model: User, as: "user", attributes: ["email"] },
      { model: Experience, as: "experiences", attributes: ["company_name"], separate: true },
    ],
    order: [["created_at", "DESC"]],
    limit: MOST_COMPARED,
    subQuery: false,
  })) as Known[];
  return candidates
    .map((candidate) => ({
      id: candidate.id,
      candidate_id: candidate.candidate_id,
      name: [candidate.first_name, candidate.last_name].filter(Boolean).join(" "),
      email: candidate.user?.email ?? null,
      location: candidate.location,
      ...compare(resume, candidate),
    }))
    .filter(({ score }) => score >= LIKELY)
    .sort((one, other) => other.score - one.score)
    .slice(0, MOST_SHOWN);
};
