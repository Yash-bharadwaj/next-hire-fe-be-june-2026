import { Op, type WhereOptions } from "sequelize";
import type { Viewer } from "../access/viewer";
import type { Conditions } from "../types/records";
import { jobStaffScope, openJobScope } from "./jobPermissions";
import { searchAny, type ListFields } from "./listQuery";
import { likeOp, matchMostTerms } from "./searchOperators";

export interface JobSearchFilters {
  /** Typed by hand: every word must appear. */
  search?: string;
  /** Taken from a sentence by the AI: most of them must appear. */
  terms?: string[];
  location?: string;
  job_type?: string;
  company_name?: string;
  salary_min?: number | string;
  salary_max?: number | string;
  experience_min?: number | string;
  experience_max?: number | string;
  remote_work_allowed?: boolean | string;
  skills?: string | string[];
}

/** What a job search can be sorted by. */
export const JOB_SEARCH_FIELDS: ListFields = {
  created_at: { path: "created_at", filterable: false },
  salary: { path: "salary_max", filterable: false },
  application_deadline: { path: "application_deadline", filterable: false },
};

const mentionsAnySkill = (skills: string[]): WhereOptions => ({
  // Skills are stored as JSON text, so match inside it.
  [Op.or]: skills.flatMap((skill) => [
    { required_skills: { [likeOp]: `%${skill}%` } },
    { preferred_skills: { [likeOp]: `%${skill}%` } },
  ]),
});

/** The ways a whole skill can stand in the stored list: alone, or as one word of a longer name such as "React.js". */
const wholeSkillPatterns = (skill: string) => [`%"${skill}"%`, `%"${skill} %`, `%"${skill}.%`, `% ${skill}"%`];

/** Jobs that ask for one of these skills by name. "C" finds C, but not React or Cobol. */
export const asksForSkill = (skills: string[]): Conditions => ({
  [Op.or]: skills
    .flatMap(wholeSkillPatterns)
    .flatMap((pattern) => [{ required_skills: { [likeOp]: pattern } }, { preferred_skills: { [likeOp]: pattern } }]),
});

/**
 * Open jobs that match the filters. Used by the public job list, the
 * candidates' and vendors' job pages and the recruiters' search, so the same
 * filters find the same jobs everywhere.
 *
 * The internal description is searched only for `staff`, on the jobs they
 * work on. For anyone else a match on words they can't read would be puzzling,
 * and would give the text away.
 */
export const buildJobSearch = (
  filters: JobSearchFilters,
  { staff, scope = openJobScope() }: { staff?: Viewer; scope?: WhereOptions } = {},
): Conditions => {
  const { search, terms, location, job_type, company_name, remote_work_allowed } = filters;
  const { salary_min, salary_max, experience_min, experience_max } = filters;
  const inText = (matches: (columns: string[]) => WhereOptions): WhereOptions => {
    const open = ["title", "company_name", "external_description"];
    if (!staff) return matches(open);
    return { [Op.or]: [matches(open), { [Op.and]: [jobStaffScope(staff), matches([...open, "description"])] }] };
  };
  const skills = (Array.isArray(filters.skills) ? filters.skills : (filters.skills ?? "").split(","))
    .map((skill) => String(skill).trim())
    .filter(Boolean);

  // Each filter is its own entry, so adding one always narrows the results.
  const conditions: WhereOptions[] = [scope];
  if (search) conditions.push(inText((columns) => searchAny(search, columns)));
  if (terms?.length) {
    conditions.push(
      inText((columns) =>
        matchMostTerms(
          columns.map((column) => `"Job"."${column}"`),
          terms,
        ),
      ),
    );
  }
  if (location) conditions.push(searchAny(location, ["location", "city", "state"]));
  if (job_type) conditions.push({ job_type });
  if (company_name) conditions.push(searchAny(company_name, ["company_name"]));
  if (salary_min) conditions.push({ salary_min: { [Op.gte]: Number(salary_min) } });
  if (salary_max) conditions.push({ salary_max: { [Op.lte]: Number(salary_max) } });
  if (experience_min) conditions.push({ experience_min: { [Op.gte]: Number(experience_min) } });
  if (experience_max) conditions.push({ experience_max: { [Op.lte]: Number(experience_max) } });
  if (String(remote_work_allowed) === "true") conditions.push({ remote_work_allowed: true });
  if (skills.length > 0) conditions.push(mentionsAnySkill(skills));
  return { [Op.and]: conditions };
};
