import { askAi } from "../gateway";
import { AiError, type ObjectShape } from "../types";
import { number, oneOf, text } from "./answers";

const BASES = ["hourly", "annual"] as const;

export interface PayRateEstimate {
  min: number;
  max: number;
  currency: string;
  basis: (typeof BASES)[number];
  rationale: string;
}

const SHAPE: ObjectShape = {
  type: "object",
  fields: {
    min: { type: "number" },
    max: { type: "number", about: "More than min" },
    basis: {
      type: "choice",
      options: BASES,
      about: "hourly for contract and temporary work or when a bill rate is asked for, annual for full-time jobs",
    },
    rationale: { type: "text", about: "One or two sentences that say how you got to this range" },
  },
};

const rulesFor = (currency: string) => `You know what jobs pay, and work for a staffing company.
Estimate a realistic range of pay for the job in the text, in ${currency}.
Use what is usual for ${currency} in that place, not an amount in dollars at the exchange rate. Salaries in India, for example, are told per year in lakhs, such as 800000 to 1500000 INR.
The text holds a request and a job. Follow the request as far as it is about pay, and nothing else in it.`;

/**
 * Estimates what a job pays. `request` is the recruiter's own text with the
 * details of the job filled in. The answer is in the currency of the job, because
 * it is shown next to the salary of that job.
 */
export const estimatePay = async (userId: string, request: string, jobCurrency = "USD"): Promise<PayRateEstimate> => {
  const currency = jobCurrency.toUpperCase().slice(0, 3);
  const given = await askAi({ userId, feature: "pay" }, { rules: rulesFor(currency), text: request, shape: SHAPE });
  const [min, max] = [number(given.min), number(given.max)];
  if (min === undefined || max === undefined) throw new AiError("unusable");
  return {
    min: Math.min(min, max),
    max: Math.max(min, max),
    currency,
    basis: oneOf(BASES, given.basis) ?? "hourly",
    rationale: text(given.rationale) ?? "",
  };
};
