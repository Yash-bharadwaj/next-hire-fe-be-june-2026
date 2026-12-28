import type { JobType, SalaryPeriod } from "@/services/recruiterService";

/** What stands in the lists of the job form. Any other document can be typed in. */

export const SALARY_PERIODS: { value: SalaryPeriod; label: string }[] = [
  { value: "month", label: "Per Month" },
  { value: "year", label: "Per Year" },
];

/** How the pay of a new job is named until someone chooses. */
export const usualPeriod = (jobType: string): SalaryPeriod => (jobType === "full_time" ? "month" : "year");

/** How often an employee is paid. */
const PAYDAYS = ["Monthly", "Semi-Monthly", "Bi-Weekly", "Weekly"];
/** After how many days a client pays an invoice. */
const INVOICES = ["Net 15", "Net 30", "Net 45", "Net 60"];

const BY_INVOICE: readonly string[] = ["contract", "temporary"] satisfies JobType[];

export const paymentTermsFor = (jobType: string): string[] => (BY_INVOICE.includes(jobType) ? INVOICES : PAYDAYS);

/** In which way someone can work, as the tax office of the country sees it. */
const TAX_TERMS: Record<string, string[]> = {
  "United States": ["W2", "1099", "Corp to Corp"],
  India: ["TDS on Salary", "TDS on Professional Fees", "GST Invoice"],
  Canada: ["T4 Employee", "T4A Contractor", "Incorporated Contractor"],
  "United Kingdom": ["PAYE", "Umbrella Company", "Inside IR35", "Outside IR35"],
  Australia: ["PAYG Employee (TFN)", "ABN Contractor", "Pty Ltd Company"],
  Germany: ["Employee (Lohnsteuer)", "Temporary Employment (AÜG)", "Freelance Invoice"],
  Singapore: ["Employee with CPF", "Employee without CPF", "Contractor Invoice"],
  "United Arab Emirates": ["Employment Contract", "Freelance Permit", "Company Invoice with VAT"],
};
const ELSEWHERE = ["Employee", "Independent Contractor", "Company to Company"];

export const taxTermsFor = (country: string): string[] => TAX_TERMS[country] ?? ELSEWHERE;

export const DOCUMENT_GROUPS = [
  {
    label: "Application",
    options: ["Resume", "Cover Letter", "Portfolio", "References", "Certifications", "Experience Letters"],
  },
  {
    label: "Identity",
    options: [
      "KYC Document",
      "Passport",
      "PAN Card",
      "Aadhaar Card",
      "Driving Licence",
      "Work Permit or Visa",
      "Proof of Address",
    ],
  },
  { label: "Education", options: ["Degree Certificate", "Mark Sheets"] },
  { label: "Pay and Bank", options: ["Payslips", "Bank Details", "Tax Form"] },
  { label: "Checks", options: ["Background Check Consent", "Police Clearance", "Medical Certificate"] },
];
/** Shown to choose with one click. */
export const USUAL_DOCUMENTS = ["Resume", "Certifications", "KYC Document"];

/** Candidates are found by their primary skills, so a long list would find nobody. The AI keeps to it too. */
export const MOST_PRIMARY_SKILLS = 5;
