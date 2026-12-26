import { statusOptions } from "@/lib/status";
import type { FormField } from "@/lib/valueForm";

const NAME: FormField[] = [
  { name: "first_name", label: "First Name", required: true },
  { name: "last_name", label: "Last Name" },
];
const EMAIL: FormField = { name: "email", label: "Email", type: "email", required: true };
const CONTACT: FormField[] = [
  { name: "phone", label: "Phone", placeholder: "+1 555 000 0000" },
  { name: "location", label: "Location", placeholder: "City, State" },
];
const AVAILABILITY: FormField = {
  name: "availability_status",
  label: "Availability",
  type: "select",
  required: true,
  options: statusOptions("availability"),
};
const EXPERIENCE: FormField = { name: "experience_years", label: "Years of Experience", type: "number", max: 50, whole: true };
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
