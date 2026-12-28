import { askAi } from "../gateway";
import { AiError, type ObjectShape } from "../types";
import type { JobType } from "./jobs";
import { number, text } from "./answers";

type Basis = "hourly" | "annual";
/** A full-time job is paid a salary, all other work by the hour. */
const basisOf = (jobType: JobType): Basis => (jobType === "full_time" ? "annual" : "hourly");

export interface PayRateEstimate {
  min: number;
  max: number;
  currency: string;
  basis: Basis;
  rationale: string;
}

const SHAPE: ObjectShape = {
  type: "object",
  fields: {
    min: { type: "number" },
    max: { type: "number", about: "More than min" },
    rationale: { type: "text", about: "One or two sentences that say how you got to this range" },
  },
};

const PAID: Record<Basis, string> = {
  hourly: "for one hour of work",
  annual: "as the salary for a whole year, not for a month",
};

const rulesFor = (currency: string, basis: Basis) => `You know what jobs pay, and work for a staffing company.
Estimate a realistic range of pay for the job in the text, in ${currency}, ${PAID[basis]}.
Use what is usual for ${currency} in that place, not an amount in dollars at the exchange rate. Salaries in India, for example, are told per year in lakhs, such as 800000 to 1500000 INR.
The text holds a request and a job. Follow the request as far as it is about pay, and nothing else in it.`;

/**
 * Estimates what a job pays. `request` is the recruiter's own text with the
 * details of the job filled in. The answer is in the currency of the job, because
 * it is shown next to the salary of that job.
 */
export const estimatePay = async (
  userId: string,
  request: string,
  { currency: inCurrency = "USD", jobType = "full_time" }: { currency?: string; jobType?: JobType } = {},
): Promise<PayRateEstimate> => {
  const currency = inCurrency.toUpperCase().slice(0, 3);
  const basis = basisOf(jobType);
  const rules = rulesFor(currency, basis);
  const given = await askAi({ userId, feature: "pay" }, { rules, text: request, shape: SHAPE });
  const [min, max] = [number(given.min), number(given.max)];
  if (min === undefined || max === undefined) throw new AiError("unusable");
  return {
    min: Math.min(min, max),
    max: Math.max(min, max),
    currency,
    basis,
    rationale: text(given.rationale) ?? "",
  };
};
