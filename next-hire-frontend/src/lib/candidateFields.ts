import { statusOptions } from "@/lib/status";
import type { CandidateProfile } from "@/services/candidateSearchService";
import type { FormField } from "@/lib/valueForm";
import type { RecordList } from "@/hooks/useRecordEdit";

const NAME: FormField[] = [
  { name: "first_name", label: "First Name", required: true },
  { name: "last_name", label: "Last Name" },
];
const EMAIL: FormField = { name: "email", label: "Email", type: "email", required: true };
const CONTACT: FormField[] = [
  { name: "phone", label: "Phone", type: "phone" },
  { name: "location", label: "Location", placeholder: "City, State" },
];
const AVAILABILITY: FormField = {
  name: "availability_status",
  label: "Availability",
  type: "select",
  required: true,
  options: statusOptions("availability"),
};
const EXPERIENCE: FormField = {
  name: "experience_years",
  label: "Years of Experience",
  type: "number",
  max: 50,
  whole: true,
};
const CURRENT_SALARY: FormField = { name: "current_salary", label: "Current Salary", type: "number" };
const EXPECTED_SALARY: FormField = { name: "expected_salary", label: "Expected Salary", type: "number" };
const CURRENCY: FormField = { name: "salary_currency", label: "Salary Currency", type: "currency" };
const SKILLS: FormField = { name: "skills", label: "Skills", type: "tags", placeholder: "Add a skill" };
const BIO: FormField = { name: "bio", label: "Bio", type: "multiline", placeholder: "Brief summary..." };

const PAY = [CURRENT_SALARY, EXPECTED_SALARY, CURRENCY];

/** The same fields, without what someone earns or asks for when the role doesn't show that. */
export const fieldsFor = (fields: FormField[], seesPay: boolean) =>
  seesPay ? fields : fields.filter((field) => !PAY.includes(field));

/** What a recruiter fills in for a new candidate. The rest is edited on the profile. */
export const NEW_CANDIDATE_FIELDS = [...NAME, EMAIL, ...CONTACT, EXPERIENCE, EXPECTED_SALARY, CURRENCY, AVAILABILITY];

/** Everything a recruiter can change on a profile. */
export const CANDIDATE_FIELDS: FormField[] = [
  ...NAME,
  ...CONTACT,
  AVAILABILITY,
  EXPERIENCE,
  CURRENT_SALARY,
  EXPECTED_SALARY,
  CURRENCY,
  { name: "linkedin_url", label: "LinkedIn URL", type: "url", placeholder: "https://linkedin.com/in/..." },
  { name: "portfolio_url", label: "Portfolio URL", type: "url", placeholder: "https://..." },
  { name: "rating", label: "Rating", type: "rating" },
  BIO,
];

/** A candidate from a resume that names no email address. It stays a draft until somebody adds one. */
export const isDraft = ({ user }: Pick<CandidateProfile, "user">) => user?.email === null;

/** What can be changed on this profile. An address that is there stays, because the candidate signs in with it. */
export const editFieldsOf = (candidate: Pick<CandidateProfile, "user">): FormField[] =>
  isDraft(candidate)
    ? CANDIDATE_FIELDS.flatMap((field) => (field === CONTACT[0] ? [{ ...EMAIL, required: false }, field] : [field]))
    : CANDIDATE_FIELDS;

/** What everyone wants to know about a candidate, and a resume doesn't always say. */
const WANTED = [EMAIL, ...CONTACT, EXPERIENCE];
export const missingOn = (candidate: CandidateProfile): string[] =>
  WANTED.filter(({ name }) =>
    name === EMAIL.name ? isDraft(candidate) : (candidate[name as keyof CandidateProfile] ?? "") === "",
  ).map(({ label }) => label);

/** What a vendor keeps about someone in their pool. The email address is fixed once the person is added. */
export const NEW_POOL_CANDIDATE_FIELDS = [
  ...NAME,
  EMAIL,
  ...CONTACT,
  EXPERIENCE,
  CURRENT_SALARY,
  EXPECTED_SALARY,
  CURRENCY,
  SKILLS,
  BIO,
];
export const POOL_CANDIDATE_FIELDS = [
  ...NAME,
  ...CONTACT,
  AVAILABILITY,
  EXPERIENCE,
  CURRENT_SALARY,
  EXPECTED_SALARY,
  CURRENCY,
  SKILLS,
  BIO,
];

/** Where each field stands on the profile. */
export const CONTACT_NAMES = [...NAME, EMAIL, ...CONTACT, { name: "linkedin_url" }, { name: "portfolio_url" }].map(
  ({ name }) => name,
);
export const WORK_NAMES = [AVAILABILITY, EXPERIENCE, ...PAY, { name: "rating" }].map(({ name }) => name);

const asOptions = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export const SKILL_LEVELS = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  expert: "Expert",
};
const SKILL_KINDS = {
  technical: "Technical",
  soft: "Soft Skill",
  language: "Language",
  certification: "Certification",
  other: "Other",
};

const START: FormField = { name: "start_date", label: "Start Date", type: "date" };
const END: FormField = { name: "end_date", label: "End Date", type: "date", notBefore: "start_date" };

/** The parts of a profile that have several entries. */
export const CANDIDATE_LISTS: Record<string, RecordList> = {
  candidateSkills: {
    noun: "skill",
    dense: true,
    fields: [
      { name: "skill_name", label: "Skill", required: true, placeholder: "Such as ABAP" },
      { name: "category", label: "Kind", type: "select", usual: "technical", options: asOptions(SKILL_KINDS) },
      {
        name: "proficiency_level",
        label: "Level",
        type: "select",
        usual: "intermediate",
        options: asOptions(SKILL_LEVELS),
      },
      { name: "years_of_experience", label: "Years", type: "number", max: 60, whole: true },
      { name: "is_primary", label: "Primary skill", type: "check" },
    ],
  },
  experiences: {
    noun: "job",
    fields: [
      { name: "job_title", label: "Job Title", required: true },
      { name: "company_name", label: "Company", required: true },
      { name: "location", label: "Location" },
      { ...START, required: true },
      { ...END, hint: "Not used for the current job" },
      { name: "is_current", label: "Works here now", type: "check" },
      { name: "description", label: "Description", type: "multiline" },
    ],
  },
  education: {
    noun: "education",
    fields: [
      { name: "degree", label: "Degree", required: true },
      { name: "field_of_study", label: "Field of Study" },
      { name: "institution_name", label: "School or University", required: true },
      { name: "grade", label: "Grade" },
      START,
      END,
      { name: "is_current", label: "Still studying", type: "check" },
    ],
  },
};

type Skill = Pick<NonNullable<CandidateProfile["candidateSkills"]>[number], "id" | "skill_name"> &
  Partial<NonNullable<CandidateProfile["candidateSkills"]>[number]>;

/** The skills of a candidate, the primary ones first. Older profiles only have a plain list of them. */
export const skillsOf = ({ candidateSkills, skills }: Pick<CandidateProfile, "candidateSkills" | "skills">): Skill[] =>
  candidateSkills?.length
    ? [...candidateSkills].sort((one, other) => Number(other.is_primary) - Number(one.is_primary))
    : (skills ?? []).map((skill_name) => ({ id: skill_name, skill_name }));

/** The same entries on someone's own profile. */
const inOwnWords = (list: string, labels: Record<string, string>) =>
  CANDIDATE_LISTS[list].fields.map((field) => ({ ...field, label: labels[field.name] ?? field.label }));
export const OWN_EXPERIENCE_FIELDS = inOwnWords("experiences", { is_current: "I work here now" });
export const OWN_SKILL_FIELDS = inOwnWords("candidateSkills", {});
