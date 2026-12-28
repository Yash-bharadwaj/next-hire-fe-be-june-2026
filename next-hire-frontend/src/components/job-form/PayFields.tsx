import { useFormContext, useWatch } from "react-hook-form";
import { JobField, SelectField, TextField } from "@/components/job-form/fields";
import type { JobForm } from "@/components/job-form/jobForm";
import { CurrencySelect } from "@/components/location-fields";
import { SALARY_PERIODS } from "@/config/jobTerms";
import { useAccess } from "@/hooks/useAccess";
import { formatSalary } from "@/lib/format";
import { toYearlySalary } from "@/lib/salary";

/** What a job pays: an hourly rate for a contract, and a salary by the month or year for the rest. */
export const PayFields = () => {
  const { seesPay } = useAccess();
  const { control } = useFormContext<JobForm>();
  const [jobType, period, currency, salaryMin, salaryMax] = useWatch({
    control,
    name: ["jobType", "salaryPeriod", "currency", "salaryMin", "salaryMax"],
  });
  const isContract = jobType === "contract";
  const isMonthly = period === "month";
  const [low, high] = [salaryMin, salaryMax].map((typed) => toYearlySalary(Number(typed) || null, period));

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-4">
      <JobField name="currency" label="Currency" hint="Follows the country, until you choose another one.">
        {(field) => <CurrencySelect value={field.value} onChange={field.onChange} />}
      </JobField>
      {isContract ? (
        seesPay && (
          <>
            <TextField name="billRateMin" label="Min Bill Rate (per Hour)" type="number" placeholder="e.g. 80" />
            <TextField name="billRateMax" label="Max Bill Rate (per Hour)" type="number" placeholder="e.g. 120" />
          </>
        )
      ) : (
        <>
          <SelectField name="salaryPeriod" label="Pay Period" placeholder="Select period" options={SALARY_PERIODS} />
          <TextField
            name="salaryMin"
            label={isMonthly ? "Min Pay per Month" : "Min Salary per Year"}
            type="number"
            placeholder={isMonthly ? "e.g. 100000" : "e.g. 1200000"}
          />
          <TextField
            name="salaryMax"
            label={isMonthly ? "Max Pay per Month" : "Max Salary per Year"}
            type="number"
            placeholder={isMonthly ? "e.g. 150000" : "e.g. 1800000"}
            hint={
              (low || high) &&
              `That is ${formatSalary({
                salary_min: low,
                salary_max: high,
                salary_currency: currency || undefined,
                salary_period: isMonthly ? "year" : "month",
              })}`
            }
          />
        </>
      )}
    </div>
  );
};
