import { statusOptions } from "@/lib/status";
import type { FormField, FormValues } from "@/lib/valueForm";

const PERIOD: FormField[] = [
  { name: "start_date", label: "Start Date", type: "date", required: true },
  { name: "end_date", label: "End Date", type: "date", notBefore: "start_date" },
];

const PAY: FormField[] = [
  { name: "salary", label: "Salary", type: "number", required: true },
  { name: "salary_currency", label: "Currency", type: "currency" },
  { name: "commission_percentage", label: "Commission %", type: "number", max: 100 },
];
const COMMISSION: FormField = { name: "commission_amount", label: "Commission", type: "number" };
const BILLING_RATE: FormField = { name: "billing_rate", label: "Billing Rate per Hour", type: "number" };

const WORK: FormField[] = [
  { name: "location", label: "Location", required: true },
  {
    name: "work_arrangement",
    label: "Work Arrangement",
    type: "select",
    options: statusOptions("workArrangement"),
  },
  { name: "placement_type", label: "Placement Type", type: "select", options: statusOptions("placementType") },
];

const NOTES: FormField = { name: "notes", label: "Notes", type: "multiline" };

const pay = (values: FormValues): FormField[] => [
  ...PAY,
  // The percentage decides, here as on the server.
  values.commission_percentage
    ? { ...COMMISSION, locked: true, hint: "Worked out from the percentage" }
    : { ...COMMISSION, hint: "Or enter a percentage" },
  ...(values.placement_type === "permanent" ? [] : [BILLING_RATE]),
];

/** What is agreed on for a new placement. */
export const newPlacementFields = (values: FormValues): FormField[] => [...PERIOD, ...pay(values), ...WORK, NOTES];

/** Everything that can be changed on a placement. */
export const placementFields = (values: FormValues, seesPay: boolean): FormField[] => [
  { name: "status", label: "Status", type: "select", options: statusOptions("placement") },
  { name: "onboarding_status", label: "Onboarding Status", type: "select", options: statusOptions("onboarding") },
  ...(values.status === "terminated"
    ? [
        { name: "termination_date", label: "Ended On", type: "date" as const },
        { name: "termination_reason", label: "Reason for the End", required: true },
      ]
    : []),
  ...PERIOD,
  ...(seesPay ? pay(values) : []),
  ...WORK,
  { name: "department", label: "Department" },
  { name: "reporting_manager", label: "Reporting Manager" },
  { name: "performance_rating", label: "Performance Rating", type: "rating" },
  NOTES,
];

/** The form after a change, with the commission that follows from the percentage. */
export const changeTerms = (values: FormValues, changes: FormValues): FormValues => {
  const next = { ...values, ...changes };
  if (next.commission_percentage) {
    const amount = Math.round(Number(next.salary) * Number(next.commission_percentage)) / 100;
    return { ...next, commission_amount: amount ? String(amount) : "" };
  }
  return "commission_percentage" in changes ? { ...next, commission_amount: "" } : next;
};
