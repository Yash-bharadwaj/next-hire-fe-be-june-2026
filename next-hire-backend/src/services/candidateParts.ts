import type { Model, ModelStatic, Transaction } from "sequelize";
import { Candidate, CandidateSkill, Education, Experience } from "../models";
import { createError, createFieldError } from "../utils/appError";

/*
 * The lists of a candidate's profile, changed as a whole by a recruiter: what
 * isn't sent any more is removed, what is new is added, and the rest keeps its id.
 */

type Entry = Record<string, unknown>;

const MOST_ENTRIES = 200;
const PART_NAMES = { candidateSkills: "skills", experiences: "work history", education: "education" };
type PartName = keyof typeof PART_NAMES;

const textOf = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const needText = (entry: Entry, name: string, label: string) => {
  const text = textOf(entry[name]);
  if (!text) throw createFieldError(name, `${label} is required`);
  return text;
};

const dayOf = (value: unknown, label: string): Date | null => {
  if (value === null || value === undefined || value === "") return null;
  const day = new Date(String(value));
  if (Number.isNaN(day.getTime())) throw createError(`${label} isn't a date`, 400);
  return day;
};

const oneOf = <T extends string>(options: readonly T[], value: unknown, usual: T): T =>
  options.find((option) => option === value) ?? usual;

const CATEGORIES = ["technical", "soft", "language", "certification", "other"] as const;
const LEVELS = ["beginner", "intermediate", "advanced", "expert"] as const;

const readSkill = (entry: Entry) => {
  const years = entry.years_of_experience;
  if (years !== null && years !== undefined && !(Number(years) >= 0 && Number(years) <= 60))
    throw createFieldError("years_of_experience", "Years of experience must be between 0 and 60");
  return {
    skill_name: needText(entry, "skill_name", "The name of the skill"),
    category: oneOf(CATEGORIES, entry.category, "technical"),
    proficiency_level: oneOf(LEVELS, entry.proficiency_level, "intermediate"),
    years_of_experience: years === null || years === undefined ? null : Math.round(Number(years)),
    is_primary: entry.is_primary === true,
  };
};

const readExperience = (entry: Entry) => {
  const start_date = dayOf(entry.start_date, "The start date");
  if (!start_date) throw createFieldError("start_date", "The start date is required");
  const is_current = entry.is_current === true;
  return {
    job_title: needText(entry, "job_title", "The job title"),
    company_name: needText(entry, "company_name", "The company"),
    location: textOf(entry.location) || null,
    start_date,
    end_date: is_current ? null : dayOf(entry.end_date, "The end date"),
    is_current,
    description: textOf(entry.description) || null,
  };
};

const readEducation = (entry: Entry) => {
  const is_current = entry.is_current === true;
  return {
    institution_name: needText(entry, "institution_name", "The school"),
    degree: needText(entry, "degree", "The degree"),
    field_of_study: textOf(entry.field_of_study) || null,
    start_date: dayOf(entry.start_date, "The start date"),
    end_date: is_current ? null : dayOf(entry.end_date, "The end date"),
    is_current,
    grade: textOf(entry.grade) || null,
  };
};

const listOf = (body: Entry, name: PartName): Entry[] | undefined => {
  const given = body[name];
  if (given === undefined) return undefined;
  if (!Array.isArray(given) || given.some((entry) => typeof entry !== "object" || entry === null))
    throw createFieldError(name, `The ${PART_NAMES[name]} must be a list`);
  if (given.length > MOST_ENTRIES)
    throw createFieldError(name, `The ${PART_NAMES[name]} can have ${MOST_ENTRIES} entries at most`);
  return given;
};

const replaceWith = async (
  model: ModelStatic<Model>,
  candidate_id: string,
  entries: { id: unknown; values: Entry }[],
  transaction: Transaction,
) => {
  const known = new Map(
    (await model.findAll({ where: { candidate_id }, transaction })).map((row) => [String(row.get("id")), row]),
  );
  const kept = new Set(entries.map(({ id }) => String(id)));
  // First, so that a skill can be removed and added again under the same name.
  for (const [id, row] of known) if (!kept.has(id)) await row.destroy({ transaction });
  for (const { id, values } of entries) {
    const row = known.get(String(id));
    if (row) await row.update(values, { transaction });
    else await model.create({ ...values, candidate_id }, { transaction });
  }
};

/** Saves the lists that were sent along. The plain list of skills on the profile always says the same. */
export const updateCandidateParts = async (candidate: Candidate, body: Entry, transaction: Transaction) => {
  const skills = listOf(body, "candidateSkills")?.map((entry) => ({ id: entry.id, values: readSkill(entry) }));
  const jobs = listOf(body, "experiences")?.map((entry) => ({ id: entry.id, values: readExperience(entry) }));
  const studies = listOf(body, "education")?.map((entry) => ({ id: entry.id, values: readEducation(entry) }));

  if (skills) {
    const names = skills.map(({ values }) => values.skill_name);
    const twice = names.find((name, index) =>
      names.slice(0, index).some((other) => other.toLowerCase() === name.toLowerCase()),
    );
    if (twice) throw createFieldError("candidateSkills", `The skill ${twice} is in the list twice`);
    await replaceWith(CandidateSkill, candidate.id, skills, transaction);
    await candidate.update({ skills: names }, { transaction });
  }
  if (jobs) await replaceWith(Experience, candidate.id, jobs, transaction);
  if (studies) await replaceWith(Education, candidate.id, studies, transaction);
  // A part that was removed leaves no trace, so the profile itself has to look changed to the AI search.
  if (skills || jobs || studies) {
    candidate.changed("updated_at", true);
    await candidate.save({ transaction });
  }
};
