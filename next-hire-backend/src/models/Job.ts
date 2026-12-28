import { keepWithTeam } from "./people";
import { keepInOrder, keepTrue } from "./fieldRules";
import { DEFAULT_COUNTRY } from "../utils/country";
import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { companyColumn } from "./ownership";
import { statusChangedAt, trackStatusChanges } from "./statusChangedAt";
import { User } from "./User";
import { currencyColumn, decimalColumn, jsonArrayColumn, wordsColumn } from "../utils/sequelizeFields";
import { nextRecordNumber } from "../utils/recordNumbers";
import type { StoredNote, StoredAttachment } from "../types/records";
import { isPastDeadline } from "../utils/jobPermissions";

export interface JobAttributes {
  id: string;
  job_id: string; // Human readable job ID like JOB-2024-001
  title: string;
  description: string;
  external_description?: string;
  company_name: string;
  location: string;
  city?: string;
  state?: string;
  country?: string;
  job_type: "full_time" | "part_time" | "contract" | "temporary";
  salary_min?: number;
  salary_max?: number;
  salary_currency: string;
  /** How the job names its salary. The amounts themselves are always for a year, see services/jobTerms.ts. */
  salary_period: "month" | "year";
  bill_rate_min?: number;
  bill_rate_max?: number;
  experience_min?: number;
  experience_max?: number;
  /** The primary skills: what the job can't be done without. */
  required_skills: string[];
  /** The secondary skills: good to have. None of them is primary too. */
  preferred_skills?: string[];
  education_requirements?: string;
  work_schedule?: "day_shift" | "night_shift" | "rotating_shift" | "flexible";
  // AI-estimated market pay/bill rate range (see aiPayRateService) - kept
  // separate from the recruiter-entered salary_min/max / bill_rate_min/max,
  // which are what's actually posted for the role.
  ai_estimated_pay_min?: number;
  ai_estimated_pay_max?: number;
  ai_estimated_pay_currency?: string;
  ai_estimated_pay_basis?: "hourly" | "annual";
  ai_estimated_pay_rationale?: string;
  ai_estimated_pay_at?: Date;
  status: "draft" | "active" | "paused" | "closed";
  priority: "low" | "medium" | "high";
  positions_available: number;
  max_submissions_allowed?: number;
  vendor_eligible: boolean; // Whether vendors can submit to this job
  /** Only the people on it and administrators know of it. */
  is_confidential: boolean;
  remote_work_allowed: boolean;
  start_date?: Date;
  end_date?: Date;
  application_deadline?: Date;
  /** The client's own number for it, which only one job of a company has. */
  client_job_id?: string | null;
  tax_terms?: string | null;
  payment_terms?: string | null;
  expenses_paid: boolean;
  spoken_languages?: string | null;
  /** What a candidate has to hand in, such as "Resume". */
  documents_required?: string[];
  deadline_passed?: boolean;
  created_by: string; // User ID of recruiter who created this job
  /** Whose job it is, and with it its submissions, interviews and placements. */
  company_id?: string | null;
  assigned_to?: string; // User ID of recruiter assigned to this job (shown as "Assigned To" in the header)
  business_partner_id?: string; // Client (BusinessPartner with is_client=true) this job is for
  client_contact_id?: string | null; // Contact at the client (BusinessPartnerContact)
  primary_recruiter_id?: string; // User ID of the recruiter who owns sourcing for this job
  account_manager_id?: string; // User ID of the account manager who owns the client relationship
  status_changed_at?: Date | null;
  created_at?: Date;
  updated_at?: Date;
  notes_history?: StoredNote[];
  attachments?: StoredAttachment[];
  embedding?: number[] | null; // Vector embedding for semantic matching
}

export type JobCreationAttributes = Optional<
  JobAttributes,
  | "id"
  | "job_id"
  | "status"
  | "priority"
  | "positions_available"
  | "vendor_eligible"
  | "is_confidential"
  | "remote_work_allowed"
  | "salary_currency"
  | "salary_period"
  | "expenses_paid"
  | "created_at"
  | "updated_at"
>;

export class Job extends Model<JobAttributes, JobCreationAttributes> implements JobAttributes {
  public id!: string;
  public job_id!: string;
  public title!: string;
  public description!: string;
  public external_description?: string;
  public company_name!: string;
  public location!: string;
  public city?: string;
  public state?: string;
  public country?: string;
  public job_type!: "full_time" | "part_time" | "contract" | "temporary";
  public salary_min?: number;
  public salary_max?: number;
  public salary_currency!: string;
  public salary_period!: "month" | "year";
  public bill_rate_min?: number;
  public bill_rate_max?: number;
  public experience_min?: number;
  public experience_max?: number;
  public required_skills!: string[];
  public preferred_skills?: string[];
  public education_requirements?: string;
  public work_schedule?: "day_shift" | "night_shift" | "rotating_shift" | "flexible";
  public ai_estimated_pay_min?: number;
  public ai_estimated_pay_max?: number;
  public ai_estimated_pay_currency?: string;
  public ai_estimated_pay_basis?: "hourly" | "annual";
  public ai_estimated_pay_rationale?: string;
  public ai_estimated_pay_at?: Date;
  public status!: "draft" | "active" | "paused" | "closed";
  public priority!: "low" | "medium" | "high";
  public positions_available!: number;
  public max_submissions_allowed?: number;
  public vendor_eligible!: boolean;
  public is_confidential!: boolean;
  public remote_work_allowed!: boolean;
  public start_date?: Date;
  public end_date?: Date;
  public application_deadline?: Date;
  public client_job_id?: string | null;
  public tax_terms?: string | null;
  public payment_terms?: string | null;
  public expenses_paid!: boolean;
  public spoken_languages?: string | null;
  public documents_required?: string[];
  /** Its last day to apply is over, so only recruiters still see it. */
  public readonly deadline_passed?: boolean;
  public created_by!: string;
  public company_id?: string | null;
  public assigned_to?: string;
  public business_partner_id?: string;
  public client_contact_id?: string | null;
  public primary_recruiter_id?: string;
  public account_manager_id?: string;

  // Timestamps
  public status_changed_at?: Date | null;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
  public notes_history?: StoredNote[];
  public attachments?: StoredAttachment[];
  public embedding?: number[] | null;

  // Associations
  public creator?: User;
  public assignee?: User;

  // Hide the raw embedding vector from API responses - it's large and only
  // used internally for similarity search.
  public toJSON(): object {
    const values: Partial<JobAttributes> = { ...this.get() };
    delete values.embedding;
    return values;
  }
}

Job.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    job_id: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true,
    },
    title: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        len: [1, 200],
      },
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    external_description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    company_name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    location: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    city: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    state: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    country: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: DEFAULT_COUNTRY,
    },
    job_type: {
      type: DataTypes.ENUM("full_time", "part_time", "contract", "temporary"),
      allowNull: false,
    },
    salary_min: decimalColumn("salary_min", 10, 2),
    salary_max: decimalColumn("salary_max", 10, 2),
    salary_currency: currencyColumn("salary_currency"),
    salary_period: {
      type: DataTypes.STRING(10),
      allowNull: false,
      defaultValue: "year",
      validate: { isIn: [["month", "year"]] },
    },
    bill_rate_min: decimalColumn("bill_rate_min", 10, 2),
    bill_rate_max: decimalColumn("bill_rate_max", 10, 2),
    experience_min: {
      type: DataTypes.INTEGER,
      allowNull: true,
      validate: {
        min: 0,
        max: 50,
      },
    },
    experience_max: {
      type: DataTypes.INTEGER,
      allowNull: true,
      validate: {
        min: 0,
        max: 50,
      },
    },
    required_skills: wordsColumn("required_skills", { allowNull: false }),
    preferred_skills: wordsColumn("preferred_skills"),
    education_requirements: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    work_schedule: {
      type: DataTypes.ENUM("day_shift", "night_shift", "rotating_shift", "flexible"),
      allowNull: true,
    },
    ai_estimated_pay_min: {
      type: DataTypes.FLOAT,
      allowNull: true,
    },
    ai_estimated_pay_max: {
      type: DataTypes.FLOAT,
      allowNull: true,
    },
    ai_estimated_pay_currency: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    ai_estimated_pay_basis: {
      type: DataTypes.ENUM("hourly", "annual"),
      allowNull: true,
    },
    ai_estimated_pay_rationale: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    ai_estimated_pay_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM("draft", "active", "paused", "closed"),
      allowNull: false,
      defaultValue: "draft",
    },
    priority: {
      type: DataTypes.ENUM("low", "medium", "high"),
      allowNull: false,
      defaultValue: "medium",
    },
    positions_available: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
      validate: {
        min: 1,
      },
    },
    max_submissions_allowed: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    is_confidential: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    vendor_eligible: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    remote_work_allowed: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    start_date: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    end_date: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    application_deadline: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    client_job_id: {
      type: DataTypes.STRING(100),
      allowNull: true,
      // Many jobs have none, but no two can have the same.
      set(this: Job, value: unknown) {
        this.setDataValue("client_job_id", (typeof value === "string" ? value.trim() || null : value) as string | null);
      },
    },
    tax_terms: { type: DataTypes.STRING(100), allowNull: true },
    payment_terms: { type: DataTypes.STRING(100), allowNull: true },
    expenses_paid: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    spoken_languages: { type: DataTypes.STRING(255), allowNull: true },
    documents_required: wordsColumn("documents_required"),
    deadline_passed: {
      type: new DataTypes.VIRTUAL(DataTypes.BOOLEAN, ["application_deadline"]),
      get(this: Job) {
        return isPastDeadline(this.getDataValue("application_deadline"));
      },
    },
    notes_history: jsonArrayColumn("notes_history"),
    attachments: jsonArrayColumn("attachments"),
    embedding: {
      type: DataTypes.TEXT,
      allowNull: true,
      get() {
        const value = this.getDataValue("embedding") as unknown as string;
        if (!value) return null;
        try {
          return JSON.parse(value);
        } catch {
          return null;
        }
      },
      set(value: number[] | null) {
        this.setDataValue("embedding", (value ? JSON.stringify(value) : null) as never);
      },
    },
    company_id: companyColumn(),
    created_by: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    assigned_to: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: User,
        key: "id",
      },
    },
    business_partner_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: "business_partners",
        key: "id",
      },
    },
    client_contact_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: "business_partner_contacts",
        key: "id",
      },
    },
    primary_recruiter_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: User,
        key: "id",
      },
    },
    account_manager_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: User,
        key: "id",
      },
    },
    status_changed_at: statusChangedAt,
  },
  {
    sequelize,
    modelName: "Job",
    // The AI vector is about 15 KB of text per row. Matching reads it with
    // `unscoped()`; nothing else needs it.
    defaultScope: { attributes: { exclude: ["embedding"] } },
    tableName: "jobs",
    hooks: {
      // The number is NOT NULL and validation runs before beforeCreate, so it
      // has to be filled in here.
      beforeValidate: async (job: Job) => {
        if (job.isNewRecord && !job.job_id) {
          job.job_id = await nextRecordNumber(Job, "job_id", `JOB-${new Date().getFullYear()}-`, 3);
        }
      },
      // However the job comes in, a skill is primary or secondary, never both.
      beforeSave: (job: Job) => {
        const primary = new Set((job.required_skills ?? []).map((skill) => skill.toLowerCase()));
        const secondary = job.preferred_skills ?? [];
        const left = secondary.filter((skill) => !primary.has(skill.toLowerCase()));
        if (left.length < secondary.length) job.preferred_skills = left;
      },
    },
    indexes: [
      {
        unique: true,
        fields: ["job_id"],
      },
      {
        fields: ["status"],
      },
      {
        fields: ["job_type"],
      },
      {
        fields: ["priority"],
      },
      {
        fields: ["created_by"],
      },
      {
        fields: ["company_id"],
      },
      {
        fields: ["vendor_eligible"],
      },
      {
        fields: ["location"],
      },
      {
        fields: ["business_partner_id"],
      },
      {
        fields: ["client_contact_id"],
      },
      {
        fields: ["primary_recruiter_id"],
      },
      {
        fields: ["account_manager_id"],
      },
    ],
  },
);

trackStatusChanges(Job);

keepInOrder(Job, [
  ["salary_min", "salary_max", "The maximum salary is below the minimum"],
  ["bill_rate_min", "bill_rate_max", "The maximum bill rate is below the minimum"],
  ["experience_min", "experience_max", "The maximum experience is below the minimum"],
  ["start_date", "end_date", "The end date is before the start date"],
]);
keepTrue(Job, (job) =>
  job.changed("application_deadline") && job.status === "active" && isPastDeadline(job.application_deadline)
    ? "The application deadline has to be today or later"
    : undefined,
);

keepWithTeam(Job, "assigned_to", "primary_recruiter_id", "account_manager_id");
