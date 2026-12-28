import type { SalaryPeriod } from "@/services/recruiterService";

/*
 * The app keeps every salary for a year, so that jobs can be searched and
 * compared. A job can name its pay by the month: then people read and type the
 * amount of one month.
 */

const PARTS: Record<SalaryPeriod, number> = { month: 12, year: 1 };
const toCents = (amount: number) => Math.round(amount * 100) / 100;

/** What is kept for an amount that somebody typed. */
export const toYearlySalary = (amount: number | null, period: SalaryPeriod): number | null =>
  amount === null ? null : toCents(amount * PARTS[period]);

/** What somebody reads of an amount that is kept. Null when there is none. */
export const toShownSalary = (yearly: number | string | null | undefined, period: SalaryPeriod = "year") =>
  yearly === null || yearly === undefined || yearly === "" ? null : toCents(Number(yearly) / PARTS[period]);
