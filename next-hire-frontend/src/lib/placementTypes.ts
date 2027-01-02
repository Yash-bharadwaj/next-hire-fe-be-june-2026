import { toFormValues, toServerValues } from "@/lib/valueForm";
import type { RecordList, RecordRow } from "@/hooks/useRecordEdit";
import type { CompensationItem, OnboardingDocument, PlacementTypeSetup } from "@/services/placementService";

export const KIND_LABELS: Record<CompensationItem["kind"], string> = {
  earning: "Earning",
  deduction: "Deduction",
  employer: "Paid by Employer",
};

const toOptions = <T extends string>(labels: Record<T, string>) =>
  (Object.entries(labels) as [T, string][]).map(([value, label]) => ({ value, label }));

export const PERIOD_LABELS = { hour: "Per Hour", month: "Per Month", year: "Per Year" };
export const PERIOD_OPTIONS = toOptions(PERIOD_LABELS);

/** What pay is made of: the same rows on a placement and in the settings. */
export const COMPENSATION_LIST: RecordList = {
  noun: "component",
  dense: true,
  fields: [
    { name: "name", label: "Component", required: true, placeholder: "HRA" },
    { name: "kind", label: "Kind", type: "select", options: toOptions(KIND_LABELS), usual: "earning" },
    {
      name: "basis",
      label: "Based On",
      type: "select",
      options: [
        { value: "amount", label: "Amount" },
        { value: "percent", label: "% of Salary" },
      ],
      usual: "amount",
    },
    { name: "value", label: "Value", type: "number" },
  ],
};

const DOCUMENT_FIELDS: RecordList["fields"] = [
  { name: "name", label: "Document", required: true, placeholder: "Signed Offer Letter" },
  { name: "required", label: "Required", type: "check", usual: "true" },
];

export const DOCUMENT_LABELS: Record<OnboardingDocument["status"], string> = {
  missing: "Missing",
  received: "Received",
  approved: "Approved",
  not_needed: "Not Needed",
};

/** In the settings: which documents a kind of employment needs. */
export const DOCUMENT_LIST: RecordList = { noun: "document", dense: true, fields: DOCUMENT_FIELDS };

/** On a placement: also how far each one is. */
export const ONBOARDING_LIST: RecordList = {
  ...DOCUMENT_LIST,
  fields: [
    ...DOCUMENT_FIELDS,
    { name: "status", label: "Status", type: "select", options: toOptions(DOCUMENT_LABELS), usual: "missing" },
  ],
};

export const toRows = ({ fields }: RecordList, entries: object[]): RecordRow[] =>
  entries.map((entry) => ({ ...toFormValues(fields, entry), id: crypto.randomUUID() }));

export const fromRows = <T>({ fields }: RecordList, rows: RecordRow[]) =>
  rows.map((row) => toServerValues(fields, row) as T);

/** The rows of another kind of employment, with what was already filled in for the same name. */
export const switchRows = (list: RecordList, entries: object[], known: RecordRow[]): RecordRow[] =>
  toRows(list, entries).map((row) => {
    const before = known.find(({ name }) => String(name).toLowerCase() === String(row.name).toLowerCase());
    if (!before) return row;
    return "value" in row && before.value === "" ? row : before;
  });

/** The amount of one component. Null while it isn't filled in. */
export const amountOf = ({ basis, value }: CompensationItem, salary: number) =>
  value === null ? null : basis === "percent" ? (salary * value) / 100 : value;

export const totalsOf = (items: CompensationItem[], salary: number) => {
  const sum = (kind: CompensationItem["kind"]) =>
    items.filter((item) => item.kind === kind).reduce((total, item) => total + (amountOf(item, salary) ?? 0), 0);
  const earnings = sum("earning");
  const deductions = sum("deduction");
  return { earnings, deductions, takeHome: earnings - deductions, cost: earnings + sum("employer") };
};

export const NEW_TYPE: PlacementTypeSetup = {
  name: "",
  placement_type: "permanent",
  country: null,
  pay_period: "year",
  compensation: [],
  documents: [],
};
