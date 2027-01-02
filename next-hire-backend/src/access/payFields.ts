import type { Viewer } from "./viewer";

/** What a job earns or costs, and what people earn or ask for. For whoever may see rates and margins. */
export const PAY_FIELDS: ReadonlySet<string> = new Set([
  "bill_rate_min",
  "bill_rate_max",
  "billing_rate",
  "commission_amount",
  "commission_percentage",
  "ai_estimated_pay_min",
  "ai_estimated_pay_max",
  "ai_estimated_pay_currency",
  "ai_estimated_pay_basis",
  "ai_estimated_pay_rationale",
  "ai_estimated_pay_at",
  "current_salary",
  "expected_salary",
  "compensation",
  "salary", // of a placement; what a job offers is salary_min and salary_max, which are public
  "totalRevenue",
  "revenueGenerated",
  "revenueChangePercent",
  "revenue",
  "totalCommission",
  "avgSalary",
  "avgCommissionPercentage",
]);

/** Only members of the team are asked: what candidates and vendors see is decided elsewhere. */
export const maySeePay = ({ role, permissions }: Viewer): boolean =>
  role !== "recruiter" || permissions.has("pay.view");

/** Of a list's fields, those this person may sort and filter by: an order gives away who earns more. */
export const listFieldsFor = <F extends { path: string }>(viewer: Viewer, fields: Record<string, F>) =>
  maySeePay(viewer)
    ? fields
    : Object.fromEntries(Object.entries(fields).filter(([, { path }]) => !PAY_FIELDS.has(path)));

/** Whoever isn't shown these can't know what they overwrite, so an edit of theirs leaves them as they are. */
export const dropPayFields = (body: unknown) => {
  if (typeof body !== "object" || body === null) return;
  for (const field of PAY_FIELDS) delete (body as Record<string, unknown>)[field];
};
