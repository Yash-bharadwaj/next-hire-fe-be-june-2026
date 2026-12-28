import { formatCompactRange, formatDateTime, formatSalary } from "@/lib/format";
import { toShownSalary } from "@/lib/salary";
import type { Job } from "@/services/recruiterService";

export type EstimatedPay = Pick<
  Job,
  | "ai_estimated_pay_min"
  | "ai_estimated_pay_max"
  | "ai_estimated_pay_currency"
  | "ai_estimated_pay_basis"
  | "ai_estimated_pay_rationale"
  | "ai_estimated_pay_at"
  | "salary_period"
>;

export const hasEstimate = (job: EstimatedPay) => job.ai_estimated_pay_min != null && job.ai_estimated_pay_max != null;

/** What the AI thinks that a job pays, in the period in which the job names its own pay. */
export const PayEstimate = ({ job }: { job: EstimatedPay }) => {
  const { ai_estimated_pay_min: low, ai_estimated_pay_max: high, salary_period: period = "year" } = job;
  const currency = job.ai_estimated_pay_currency || "USD";
  const isHourly = job.ai_estimated_pay_basis === "hourly";
  const range = isHourly
    ? formatCompactRange(low, high, { suffix: "/hr", currency })
    : formatCompactRange(toShownSalary(low, period), toShownSalary(high, period), {
        suffix: period === "month" ? "/mo" : "/yr",
        currency,
      });
  return (
    <div className="space-y-2">
      <p className="text-xl font-semibold text-indigo-700">{range}</p>
      {!isHourly && (
        <p className="text-sm text-foreground/80">
          {formatSalary({
            salary_min: low,
            salary_max: high,
            salary_currency: currency,
            salary_period: period === "month" ? "year" : "month",
          })}
        </p>
      )}
      {job.ai_estimated_pay_rationale && (
        <p className="text-sm text-muted-foreground">{job.ai_estimated_pay_rationale}</p>
      )}
      {job.ai_estimated_pay_at && (
        <p className="text-xs text-muted-foreground">Estimated {formatDateTime(job.ai_estimated_pay_at)}</p>
      )}
    </div>
  );
};
