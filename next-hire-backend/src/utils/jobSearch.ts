import { Op, type WhereOptions } from "sequelize";
import type { Viewer } from "../access/viewer";
import type { Conditions } from "../types/records";
import { jobStaffScope, openJobScope } from "./jobPermissions";
import { searchAny, type ListFields } from "./listQuery";
import { containing, likeOp, matchMostTerms } from "./searchOperators";

export interface JobSearchFilters {
  /** Typed by hand: every word must appear. */
  search?: string;
  /** Taken from a sentence by the AI: most of them must appear. */
  terms?: string[];
  /** When that finds nothing: one of these in the title or the skills is enough. */
  anyTerms?: string[];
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
  [Op.or]: skills.flatMap((skill) => [{ required_skills: containing(skill) }, { preferred_skills: containing(skill) }]),
});

/** The ways a whole skill can stand in the stored list: alone, or as one word of a longer name such as "React.js". */
const wholeSkillPatterns = (skill: string) => [`%"${skill}"%`, `%"${skill} %`, `%"${skill}.%`, `% ${skill}"%`];

/** Jobs that ask for one of these skills by name. "C" finds C, but not React or Cobol. */
export const asksForSkill = (skills: string[]): Conditions => ({
  [Op.or]: skills
    .flatMap(wholeSkillPatterns)
    .flatMap((pattern) => [{ required_skills: { [likeOp]: pattern } }, { preferred_skills: { [likeOp]: pattern } }]),
});

const atLeast = (column: string, amount: number | string) => ({
  [Op.or]: [{ [column]: { [Op.is]: null } }, { [column]: { [Op.gte]: Number(amount) } }],
});
const atMost = (column: string, amount: number | string) => ({
  [Op.or]: [{ [column]: { [Op.is]: null } }, { [column]: { [Op.lte]: Number(amount) } }],
});

/** For staff: what is open, and every job they work on, also as a draft or paused. */
const staffSearchScope = (staff: Viewer): WhereOptions => ({ [Op.or]: [openJobScope(), jobStaffScope(staff)] });

/**
 * Jobs that match the filters: the open ones, and for staff their own too. Used by the public job list, the
 * candidates' and vendors' job pages and the recruiters' search, so the same
 * filters find the same jobs everywhere.
 *
 * The internal description is searched only for `staff`, on the jobs they
 * work on. For anyone else a match on words they can't read would be puzzling,
 * and would give the text away.
 */
export const buildJobSearch = (
  filters: JobSearchFilters,
  { staff, scope = staff ? staffSearchScope(staff) : openJobScope() }: { staff?: Viewer; scope?: WhereOptions } = {},
): Conditions => {
  const { search, terms, anyTerms, location, job_type, company_name, remote_work_allowed } = filters;
  const { salary_min, salary_max, experience_min, experience_max } = filters;
  const inText = (matches: (columns: string[]) => WhereOptions): WhereOptions => {
    const open = [
      ...["title", "company_name", "external_description", "required_skills", "preferred_skills"],
      ...["job_id", "location", "city"],
    ];
    if (!staff) return matches(open);
    return {
      [Op.or]: [
        matches(open),
        { [Op.and]: [jobStaffScope(staff), matches([...open, "description", "client_job_id"])] },
      ],
    };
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
  if (anyTerms?.length) {
    conditions.push({
      [Op.or]: anyTerms.flatMap((term) =>
        ["title", "required_skills", "preferred_skills"].map((column) => ({ [column]: containing(term) })),
      ),
    });
  }
  if (location) conditions.push(searchAny(location, ["location", "city", "state", "country"]));
  if (job_type) conditions.push({ job_type });
  if (company_name) conditions.push(searchAny(company_name, ["company_name"]));
  // The ranges have to meet. A job that doesn't say what it pays or asks for isn't left out.
  if (salary_min) conditions.push(atLeast("salary_max", salary_min));
  if (salary_max) conditions.push(atMost("salary_min", salary_max));
  if (experience_min) conditions.push(atLeast("experience_max", experience_min));
  if (experience_max) conditions.push(atMost("experience_min", experience_max));
  if (String(remote_work_allowed) === "true") conditions.push({ remote_work_allowed: true });
  if (skills.length > 0) conditions.push(mentionsAnySkill(skills));
  return { [Op.and]: conditions };
};
