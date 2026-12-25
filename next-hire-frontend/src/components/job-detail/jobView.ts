import {
  formatCompactCurrency,
  formatCompactRange,
  formatCurrency,
  formatPersonName,
  formatExperienceRange,
} from "@/lib/format";

import type { Job } from "@/services/recruiterService";

const WORK_HOURS_PER_YEAR = 2080;

interface JobPay {
  job_type?: string;
  salary_min?: number;
  salary_max?: number;
  bill_rate_min?: number;
  bill_rate_max?: number;
  salary_currency?: string;
}

const averageHourlyAmount = (job: JobPay): number | null => {
  const isContract = job.job_type === "contract";
  const range = isContract ? [job.bill_rate_min, job.bill_rate_max] : [job.salary_min, job.salary_max];
  const known = range.map(Number).filter((amount) => amount > 0);
  if (known.length === 0) return null;
  const average = known.reduce((sum, amount) => sum + amount, 0) / known.length;
  return Math.round(isContract ? average : average / WORK_HOURS_PER_YEAR);
};

/** The bill rate for contract jobs, or the salary spread over a working year. */
export const averageHourlyRate = (job: Job): string | null => {
  const amount = averageHourlyAmount(job);
  return amount === null ? null : formatCurrency(amount, job.salary_currency || undefined);
};

/** What the job says about money, as the first line of its profitability: a year of the rate it names. */
export const firstRate = (job: JobPay) => {
  const rate = averageHourlyAmount(job);
  if (!rate) return null;
  return { isRevenue: job.job_type === "contract", rate, hours: WORK_HOURS_PER_YEAR };
};

/** The job as this page words it: names, ranges and fallbacks worked out. */
export const getJobView = (apiJob: Job) => {
  return {
    ...apiJob,
    jobTitle: apiJob.title,
    customer: apiJob.client?.name || apiJob.company_name,
    jobDescription: apiJob.description,
    createdOn: apiJob.created_at,
    experience: formatExperienceRange(apiJob.experience_min, apiJob.experience_max),
    // Rough client rate: the salary plus a 55% markup.
    estimatedBilling: formatCompactCurrency(
      apiJob.job_type !== "contract" && (apiJob.salary_min || apiJob.salary_max)
        ? Number(apiJob.salary_min || apiJob.salary_max) * 1.55
        : null,
      apiJob.salary_currency,
    ),
    salary:
      apiJob.job_type === "contract"
        ? apiJob.bill_rate_min || apiJob.bill_rate_max
          ? `${formatCompactRange(apiJob.bill_rate_min, apiJob.bill_rate_max, { suffix: "/hr", currency: apiJob.salary_currency })}`
          : null
        : apiJob.salary_min || apiJob.salary_max
          ? formatCompactRange(apiJob.salary_min, apiJob.salary_max, { currency: apiJob.salary_currency })
          : null,
    primarySkills: apiJob.required_skills || [],
    secondarySkills: apiJob.preferred_skills || [],
    state: apiJob.location || apiJob.city || apiJob.state || "Remote",
    clientContactName: apiJob.clientContact?.name || null,
    clientContactEmail: apiJob.clientContact?.email || apiJob.client?.primary_email || null,
    clientContactPhone: apiJob.clientContact?.phone || apiJob.client?.primary_phone || null,
    endClient: apiJob.client?.name || apiJob.company_name,
    primaryRecruiterName: formatPersonName(apiJob.primaryRecruiter),
    accountManagerName: formatPersonName(apiJob.accountManager),
    assignedToName: formatPersonName(apiJob.assignee),
  };
};

export type JobView = ReturnType<typeof getJobView>;
