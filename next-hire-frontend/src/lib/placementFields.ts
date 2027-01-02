import { statusOptions } from "@/lib/status";
import { PERIOD_LABELS, PERIOD_OPTIONS } from "@/lib/placementTypes";
import type { PayPeriod, PlacementTypeSetup } from "@/services/placementService";
import type { FormField, FormValues } from "@/lib/valueForm";

const PERIOD: FormField[] = [
  { name: "start_date", label: "Start Date", type: "date", required: true },
  { name: "end_date", label: "End Date", type: "date", notBefore: "start_date" },
];

const SALARY: FormField = { name: "salary", label: "Salary", type: "number", required: true };
const PAY: FormField[] = [
  SALARY,
  { name: "salary_currency", label: "Currency", type: "currency" },
  { name: "pay_period", label: "Salary Is Paid", type: "select", options: PERIOD_OPTIONS },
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

/** The kind of employment: brings its own compensation and documents. */
const employmentType = (values: FormValues, types: PlacementTypeSetup[]): FormField => {
  const names = types.map(({ name }) => name);
  const current = String(values.employment_type ?? "");
  // One that was renamed or deleted since.
  if (current && !names.includes(current)) names.unshift(current);
  return {
    name: "employment_type",
    label: "Employment Type",
    type: "select",
    options: names.map((name) => ({ value: name, label: name })),
    hint: "Brings its compensation components and required documents",
  };
};

const NOTES: FormField = { name: "notes", label: "Notes", type: "multiline" };

const pay = (values: FormValues): FormField[] => [
  ...PAY.map((field) =>
    field === SALARY && values.pay_period
      ? { ...field, hint: `The amount ${PERIOD_LABELS[values.pay_period as PayPeriod].toLowerCase()}` }
      : field,
  ),
  // The percentage decides, here as on the server.
  values.commission_percentage
    ? { ...COMMISSION, locked: true, hint: "Worked out from the percentage" }
    : { ...COMMISSION, hint: "Or enter a percentage" },
  ...(values.placement_type === "permanent" ? [] : [BILLING_RATE]),
];

/** What is agreed on for a new placement. */
export const newPlacementFields = (values: FormValues, types: PlacementTypeSetup[] = []): FormField[] => [
  ...PERIOD,
  employmentType(values, types),
  ...pay(values),
  ...WORK,
  NOTES,
];

const names = (fields: FormField[]) => fields.map(({ name }) => name);

// Where each field is on the page.
export const TERMS_NAMES = names([...PERIOD, ...WORK]);
export const PAY_NAMES = ["employment_type", ...names([...PAY, COMMISSION, BILLING_RATE])];
export const DETAIL_NAMES = [
  "status",
  "termination_date",
  "termination_reason",
  "department",
  "reporting_manager",
  "notes",
];

/** Everything that can be changed on a placement. */
export const placementFields = (
  values: FormValues,
  seesPay: boolean,
  types: PlacementTypeSetup[] = [],
): FormField[] => [
  { name: "status", label: "Status", type: "select", options: statusOptions("placement") },
  { name: "onboarding_status", label: "Onboarding Status", type: "select", options: statusOptions("onboarding") },
  ...(values.status === "terminated"
    ? [
        { name: "termination_date", label: "Ended On", type: "date" as const },
        { name: "termination_reason", label: "Reason for the End", required: true },
      ]
    : []),
  ...PERIOD,
  employmentType(values, types),
  ...(seesPay ? pay(values) : []),
  ...WORK,
  { name: "department", label: "Department" },
  { name: "reporting_manager", label: "Reporting Manager" },
  { name: "performance_rating", label: "Performance Rating", type: "rating" },
  {
    name: "performance_notes",
    label: "Performance Notes",
    type: "multiline",
    placeholder: "How is the candidate performing in this placement?",
  },
  ...(values.placement_type === "permanent"
    ? []
    : [
        {
          name: "renewal_status",
          label: "Renewal Status",
          type: "select" as const,
          options: statusOptions("renewal"),
        },
        { name: "renewal_date", label: "Renewal Date", type: "date" as const },
      ]),
  NOTES,
];

/** With every field that a choice can bring up. */
export const ALL_PLACEMENT_FIELDS = placementFields({ status: "terminated", placement_type: "contract" }, true);

/** The form after a change, with what follows from the employment type and from the percentage. */
export const changeTerms = (values: FormValues, changes: FormValues, types: PlacementTypeSetup[] = []): FormValues => {
  const type = types.find(({ name }) => name === changes.employment_type);
  const ofType: FormValues = type ? { placement_type: type.placement_type, pay_period: type.pay_period } : {};
  // A yearly amount isn't an hourly one. It has to be entered again.
  if (type && values.pay_period && values.pay_period !== type.pay_period) ofType.salary = "";
  const next = { ...values, ...ofType, ...changes };
  if (next.commission_percentage) {
    const amount = Math.round(Number(next.salary) * Number(next.commission_percentage)) / 100;
    return { ...next, commission_amount: amount ? String(amount) : "" };
  }
  return "commission_percentage" in changes ? { ...next, commission_amount: "" } : next;
};
