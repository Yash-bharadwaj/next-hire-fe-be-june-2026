import { col, fn, Op, where, type Transaction } from "sequelize";
import { Job } from "../models";
import { createFieldError } from "../utils/appError";

/*
 * What a job is paid and agreed on. Salaries are kept for a year, whatever a job
 * says, so that jobs can be searched and compared. `salary_period` tells how this
 * job names its pay: 1,200,000 with "month" is 100,000 a month.
 */

export const SALARY_PERIODS = ["month", "year"] as const;
export type SalaryPeriod = (typeof SALARY_PERIODS)[number];

/** How the pay of a new job is named: a full-time job by the month, unless its salary came as one for a year. */
export const usualPeriod = ({ job_type, salary_min, salary_max }: Partial<Job>): SalaryPeriod =>
  job_type === "full_time" && !salary_min && !salary_max ? "month" : "year";

/** The other job of this company that has the client's number for it already, in whatever capital letters. */
export const jobWithClientNumber = async (
  number: unknown,
  { except, transaction }: { except?: string; transaction?: Transaction } = {},
): Promise<Job | null> => {
  const wanted = typeof number === "string" ? number.trim() : "";
  if (!wanted) return null;
  return Job.findOne({
    where: {
      [Op.and]: [
        where(fn("LOWER", col("client_job_id")), fn("LOWER", wanted)),
        ...(except ? [{ id: { [Op.ne]: except } }] : []),
      ],
    },
    transaction,
  });
};

/** The database refuses a second one as well. This says so in words, at the field. */
export const assertFreeClientNumber = async (
  number: unknown,
  options: { except?: string; transaction?: Transaction } = {},
) => {
  if (await jobWithClientNumber(number, options)) {
    throw createFieldError("client_job_id", "Another job has this Client Job ID already", 409);
  }
};
