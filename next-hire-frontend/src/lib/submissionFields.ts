import type { FormField } from "@/lib/valueForm";

/** What can be changed on a submission. Its status moves through Update Status, which also tells people. */
export const submissionFields = (seesPay: boolean): FormField[] => [
  ...(seesPay ? [{ name: "expected_salary", label: "Expected Salary", type: "number" as const }] : []),
  { name: "availability_date", label: "Available From", type: "date" },
  { name: "cover_letter", label: "Cover Letter", type: "multiline", rows: 10 },
];

export const SUBMISSION_NAMES = submissionFields(true).map(({ name }) => name);
