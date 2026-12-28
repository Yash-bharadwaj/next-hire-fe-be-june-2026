import { withoutTags } from "@/lib/tags";
import { toShownSalary, toYearlySalary } from "@/lib/salary";
import { z } from "zod";
import type {
  CreateJobRequest,
  Job,
  JobPriority,
  JobStatus,
  JobType,
  SalaryPeriod,
  WorkSchedule,
} from "@/services/recruiterService";

const amount = z.string().refine((value) => !value || Number(value) >= 0, "Enter 0 or more");
const wholeNumber = (least: number) =>
  z.string().refine((value) => !value || (Number.isInteger(Number(value)) && Number(value) >= least), {
    error: `Enter a whole number, ${least} or more`,
  });

const RANGES = [
  ["salaryMin", "salaryMax", "The highest salary is below the lowest"],
  ["billRateMin", "billRateMax", "The highest rate is below the lowest"],
  ["experienceMin", "experienceMax", "The most experience is below the least"],
] as const;

export const jobFormSchema = z
  .object({
    title: z.string().trim().min(1, "Enter a job title").max(200, "Use at most 200 characters"),
    clientId: z.string(),
    /** The company of a job that came from another system, when it is not one of the clients. */
    otherCompany: z.string(),
    clientContactId: z.string(),
    primaryRecruiterId: z.string(),
    accountManagerId: z.string(),
    jobType: z.string().min(1, "Choose a job type"),
    priority: z.string(),
    status: z.string(),
    location: z.string().trim().min(1, "Enter a location"),
    country: z.string(),
    state: z.string(),
    city: z.string(),
    salaryMin: amount,
    salaryMax: amount,
    salaryPeriod: z.enum(["month", "year"]),
    billRateMin: amount,
    billRateMax: amount,
    currency: z.string(),
    description: z.string().trim().min(1, "Enter a description"),
    externalDescription: z.string(),
    startDate: z.string(),
    endDate: z.string(),
    applicationDeadline: z.string(),
    clientJobId: z.string().trim().max(100, "Use at most 100 characters"),
    experienceMin: wholeNumber(0),
    experienceMax: wholeNumber(0),
    workSchedule: z.string(),
    education: z.string(),
    requiredSkills: z.array(z.string()),
    preferredSkills: z.array(z.string()),
    spokenLanguages: z.string().trim().max(255, "Use at most 255 characters"),
    documentsRequired: z.array(z.string()),
    positions: wholeNumber(1),
    maxSubmissions: wholeNumber(1),
    taxTerms: z.string(),
    paymentTerms: z.string(),
    expensePaid: z.boolean(),
    vendorEligible: z.boolean(),
    isConfidential: z.boolean(),
    remoteWorkAllowed: z.boolean(),
  })
  .superRefine((job, context) => {
    const report = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });

    if (!job.clientId && !job.otherCompany) report("clientId", "Choose a client");
    for (const [least, most, message] of RANGES) {
      if (job[least] && job[most] && Number(job[most]) < Number(job[least])) report(most, message);
    }
    // Days are written as "2026-01-31", so text order is date order.
    if (job.startDate && job.endDate && job.endDate < job.startDate) {
      report("endDate", "End date must be on or after the start date");
    }
    const lastDeadline = job.startDate || job.endDate;
    if (job.applicationDeadline && lastDeadline && job.applicationDeadline > lastDeadline) {
      report("applicationDeadline", `Must be on or before the ${job.startDate ? "start" : "end"} date`);
    }
  });

export type JobForm = z.infer<typeof jobFormSchema>;

/** The names of all fields that hold a T, e.g. FieldOf<boolean> for the switches. */
export type FieldOf<T> = { [K in keyof JobForm]: JobForm[K] extends T ? K : never }[keyof JobForm];

export const EMPTY_JOB_FORM: JobForm = {
  title: "",
  clientId: "",
  otherCompany: "",
  clientContactId: "",
  primaryRecruiterId: "",
  accountManagerId: "",
  jobType: "",
  priority: "medium",
  status: "active",
  location: "",
  country: "United States",
  state: "",
  city: "",
  salaryMin: "",
  salaryMax: "",
  salaryPeriod: "year",
  billRateMin: "",
  billRateMax: "",
  currency: "USD",
  description: "",
  externalDescription: "",
  startDate: "",
  endDate: "",
  applicationDeadline: "",
  clientJobId: "",
  experienceMin: "",
  experienceMax: "",
  workSchedule: "",
  education: "",
  requiredSkills: [],
  preferredSkills: [],
  spokenLanguages: "",
  documentsRequired: [],
  positions: "1",
  maxSubmissions: "",
  taxTerms: "",
  paymentTerms: "",
  expensePaid: false,
  vendorEligible: true,
  isConfidential: false,
  remoteWorkAllowed: false,
};

const toText = (value: number | string | null | undefined) => (value === null || value === undefined ? "" : `${value}`);
const toDay = (value?: string | null) => value?.slice(0, 10) ?? "";

export const toJobForm = (job: Job): JobForm => {
  const salaryPeriod = job.salary_period ?? "year";
  return {
    title: job.title,
    clientId: toText(job.business_partner_id),
    otherCompany: job.business_partner_id ? "" : toText(job.company_name),
    clientContactId: toText(job.client_contact_id),
    primaryRecruiterId: toText(job.primary_recruiter_id),
    accountManagerId: toText(job.account_manager_id),
    jobType: job.job_type,
    priority: job.priority,
    status: job.status,
    location: job.location,
    country: toText(job.country),
    state: toText(job.state),
    city: toText(job.city),
    salaryMin: toText(toShownSalary(job.salary_min, salaryPeriod)),
    salaryMax: toText(toShownSalary(job.salary_max, salaryPeriod)),
    salaryPeriod,
    billRateMin: toText(job.bill_rate_min),
    billRateMax: toText(job.bill_rate_max),
    currency: job.salary_currency || EMPTY_JOB_FORM.currency,
    description: job.description,
    externalDescription: toText(job.external_description),
    startDate: toDay(job.start_date),
    endDate: toDay(job.end_date),
    applicationDeadline: toDay(job.application_deadline),
    clientJobId: toText(job.client_job_id),
    experienceMin: toText(job.experience_min),
    experienceMax: toText(job.experience_max),
    workSchedule: toText(job.work_schedule),
    education: toText(job.education_requirements),
    requiredSkills: job.required_skills ?? [],
    preferredSkills: withoutTags(job.preferred_skills ?? [], job.required_skills ?? []),
    spokenLanguages: toText(job.spoken_languages),
    documentsRequired: job.documents_required ?? [],
    positions: toText(job.positions_available) || "1",
    maxSubmissions: toText(job.max_submissions_allowed),
    taxTerms: toText(job.tax_terms),
    paymentTerms: toText(job.payment_terms),
    expensePaid: job.expenses_paid ?? false,
    vendorEligible: job.vendor_eligible,
    isConfidential: job.is_confidential,
    remoteWorkAllowed: job.remote_work_allowed,
  };
};

const toNumber = (value: string) => (value.trim() ? Number(value) : null);

/** Empty fields are sent as null, so that clearing one is saved too. */
export const toJobRequest = (form: JobForm): CreateJobRequest => {
  const isContract = form.jobType === "contract";
  const period: SalaryPeriod = form.salaryPeriod;
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    external_description: form.externalDescription.trim(),
    business_partner_id: form.clientId || undefined,
    client_contact_id: form.clientContactId || null,
    primary_recruiter_id: form.primaryRecruiterId || null,
    account_manager_id: form.accountManagerId || null,
    location: form.location.trim(),
    country: form.country || undefined,
    state: form.state || null,
    city: form.city || null,
    job_type: form.jobType as JobType,
    priority: form.priority as JobPriority,
    status: form.status as JobStatus,
    salary_min: isContract ? null : toYearlySalary(toNumber(form.salaryMin), period),
    salary_max: isContract ? null : toYearlySalary(toNumber(form.salaryMax), period),
    salary_period: isContract ? "year" : period,
    bill_rate_min: isContract ? toNumber(form.billRateMin) : null,
    bill_rate_max: isContract ? toNumber(form.billRateMax) : null,
    salary_currency: form.currency,
    experience_min: toNumber(form.experienceMin),
    experience_max: toNumber(form.experienceMax),
    required_skills: form.requiredSkills,
    preferred_skills: form.preferredSkills,
    education_requirements: form.education.trim() || null,
    work_schedule: (form.workSchedule || null) as WorkSchedule | null,
    positions_available: toNumber(form.positions) ?? 1,
    max_submissions_allowed: toNumber(form.maxSubmissions),
    vendor_eligible: form.vendorEligible,
    is_confidential: form.isConfidential,
    remote_work_allowed: form.remoteWorkAllowed,
    start_date: form.startDate || null,
    end_date: form.endDate || null,
    application_deadline: form.applicationDeadline || null,
    client_job_id: form.clientJobId.trim() || null,
    tax_terms: form.taxTerms || null,
    payment_terms: form.paymentTerms || null,
    expenses_paid: form.expensePaid,
    spoken_languages: form.spokenLanguages.trim() || null,
    documents_required: form.documentsRequired,
  };
};
