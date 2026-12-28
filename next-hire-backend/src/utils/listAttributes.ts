import { col, fn, type ProjectionAlias } from "sequelize";

/**
 * What a list row carries. The long texts, notes and files of a record are
 * read on its own page. Lists show at most two lines of a text, so they get
 * the start of it.
 */
const SNIPPET_LENGTH = 300;

const snippet = (model: string, column: string): ProjectionAlias => [
  fn("SUBSTR", col(`${model}.${column}`), 1, SNIPPET_LENGTH),
  column,
];

export const JOB_LIST_ATTRIBUTES: (string | ProjectionAlias)[] = [
  "id",
  "job_id",
  "title",
  snippet("Job", "description"),
  snippet("Job", "external_description"),
  "company_name",
  "business_partner_id",
  "location",
  "city",
  "state",
  "country",
  "job_type",
  "salary_min",
  "salary_max",
  "salary_currency",
  "salary_period",
  "bill_rate_min",
  "bill_rate_max",
  "experience_min",
  "experience_max",
  "required_skills",
  "status",
  "priority",
  "positions_available",
  "max_submissions_allowed",
  "vendor_eligible",
  "is_confidential",
  "remote_work_allowed",
  "start_date",
  "end_date",
  "application_deadline",
  "client_job_id",
  "deadline_passed",
  "created_by",
  "assigned_to",
  "primary_recruiter_id",
  "account_manager_id",
  "created_at",
  "updated_at",
];

export const CANDIDATE_LIST_ATTRIBUTES: (string | ProjectionAlias)[] = [
  "id",
  "user_id",
  "company_id",
  "candidate_id",
  "first_name",
  "last_name",
  "phone",
  "location",
  "current_salary",
  "expected_salary",
  "salary_currency",
  "experience_years",
  "availability_status",
  "skills",
  "rating",
  snippet("Candidate", "bio"),
  "created_at",
  "updated_at",
];
