import { editFieldsOf, isDraft, missingOn } from "@/lib/candidateFields";
import type { CandidateProfile } from "@/services/candidateSearchService";
import { publicDescription } from "@/lib/jobDescription";
import { describe, expect, it } from "vitest";
import { paymentTermsFor, taxTermsFor, usualPeriod } from "@/config/jobTerms";
import { formatPay, formatSalary } from "@/lib/format";
import { EMPTY_JOB_FORM, jobFormSchema, toJobForm, toJobRequest } from "@/components/job-form/jobForm";
import { changeTerms, placementFields } from "@/lib/placementFields";
import {
  findMissing,
  findProblem,
  toFormValues,
  toServerValues,
  type FormField,
  type FormValues,
} from "@/lib/valueForm";
import type { Job } from "@/services/recruiterService";

const FIELDS: FormField[] = [
  { name: "name", label: "Name", required: true },
  { name: "years", label: "Years", type: "number" },
  { name: "skills", label: "Skills", type: "tags" },
];

describe("simple forms", () => {
  it("shows a record and sends it back unchanged", () => {
    const record = { name: "Asha", years: 4, skills: ["React"] };
    expect(toFormValues(FIELDS, record)).toEqual({ name: "Asha", years: "4", skills: ["React"] });
    expect(toServerValues(FIELDS, toFormValues(FIELDS, record))).toEqual(record);
  });

  it("sends a cleared field as null, so that it is cleared on the server too", () => {
    expect(toServerValues(FIELDS, { name: " Asha ", years: "", skills: [] })).toEqual({
      name: "Asha",
      years: null,
      skills: [],
    });
  });

  it("finds a required field that is empty", () => {
    expect(findMissing(FIELDS, toFormValues(FIELDS))?.name).toBe("name");
    expect(findMissing(FIELDS, toFormValues(FIELDS, { name: "Asha" }))).toBeUndefined();
  });
});

describe("job form", () => {
  const form = {
    ...EMPTY_JOB_FORM,
    title: "Engineer",
    clientId: "client",
    jobType: "full_time",
    location: "Pune",
    description: "Build things",
  };
  const problems = (changes: Partial<typeof form>) =>
    jobFormSchema.safeParse({ ...form, ...changes }).error?.issues.map((issue) => issue.path[0]) ?? [];

  it("accepts a filled-in job and points at what is wrong", () => {
    expect(problems({})).toEqual([]);
    expect(problems({ title: " " })).toEqual(["title"]);
    expect(problems({ salaryMin: "20", salaryMax: "10" })).toEqual(["salaryMax"]);
    expect(problems({ startDate: "2026-05-02", endDate: "2026-05-01" })).toEqual(["endDate"]);
    expect(problems({ startDate: "2026-05-02", applicationDeadline: "2026-05-03" })).toEqual(["applicationDeadline"]);
  });

  it("asks for a client, unless the job came from another system with a company of its own", () => {
    expect(problems({ clientId: "" })).toEqual(["clientId"]);
    expect(problems({ clientId: "", title: " " }).sort()).toEqual(["clientId", "title"]);
    expect(problems({ clientId: "", otherCompany: "Acme" })).toEqual([]);
    expect(toJobForm({ ...toJobRequest({ ...form, clientId: "" }), company_name: "Acme" } as Job).otherCompany).toBe(
      "Acme",
    );
  });

  it("keeps everything when a job is saved and opened again", () => {
    const filled = {
      ...form,
      externalDescription: "For candidates",
      taxTerms: "W2",
      clientJobId: "ABC-1",
      expensePaid: true,
      salaryMin: "10",
      salaryMax: "20",
      startDate: "2026-05-02",
      documentsRequired: ["Resume"],
      spokenLanguages: "English",
      paymentTerms: "Net 30",
    };
    expect(toJobForm(toJobRequest(filled) as Job)).toEqual(filled);
  });

  it("keeps pay for a year, and shows it in the period of the job", () => {
    const monthly = { ...form, salaryMin: "100000", salaryMax: "150000.5", salaryPeriod: "month" as const };
    const request = toJobRequest(monthly);
    expect([request.salary_min, request.salary_max, request.salary_period]).toEqual([1200000, 1800006, "month"]);
    expect(toJobForm(request as Job)).toMatchObject({ salaryMin: "100000", salaryMax: "150000.5" });
    // A contract has an hourly rate, and no salary at all.
    const contract = toJobRequest({ ...monthly, jobType: "contract", billRateMin: "80" });
    expect([contract.salary_min, contract.salary_period, contract.bill_rate_min]).toEqual([null, "year", 80]);
  });

  it("writes pay with the period that the job has", () => {
    const pay = { salary_min: 1200000, salary_max: 1800000, salary_currency: "INR" };
    expect(formatSalary({ ...pay, salary_period: "month" })).toBe("₹1,00,000 - ₹1,50,000 per month");
    expect(formatSalary(pay)).toBe("₹12,00,000 - ₹18,00,000 per year");
    expect(formatSalary({ salary_max: 90000 })).toBe("Up to $90,000 per year");
    expect(formatSalary({})).toBe("Salary not specified");
    expect(formatPay({ ...pay, salary_period: "month" })).toBe("₹1L/mo - ₹1.5L/mo");
    expect(formatPay({ ...pay, job_type: "contract", bill_rate_min: 900 })).toBe("₹900/hr+");
    expect(formatPay({})).toBe("");
  });

  it("offers the tax terms of the country, and how people are paid for the type of job", () => {
    expect(taxTermsFor("United States")).toContain("W2");
    expect(taxTermsFor("India")).not.toContain("W2");
    expect(taxTermsFor("Peru")).toEqual(["Employee", "Independent Contractor", "Company to Company"]);
    expect(paymentTermsFor("full_time")).toContain("Bi-Weekly");
    expect(paymentTermsFor("contract")).toContain("Net 30");
    expect([usualPeriod("full_time"), usualPeriod("contract")]).toEqual(["month", "year"]);
  });

  it("shows candidates only the external description", () => {
    expect(publicDescription({ external_description: "Hello\n" })).toBe("Hello");
    expect(publicDescription({ external_description: null })).toBe("");
  });
});

describe("the terms of a placement", () => {
  const terms = { placement_type: "permanent", salary: "1200000", commission_percentage: "", commission_amount: "" };

  it("works the commission out from the percentage, and again when the salary changes", () => {
    const withShare = changeTerms(terms, { commission_percentage: "8.5" });
    expect(withShare.commission_amount).toBe("102000");
    expect(changeTerms(withShare, { salary: "1000000" }).commission_amount).toBe("85000");
    expect(changeTerms(withShare, { commission_percentage: "" }).commission_amount).toBe("");
    expect(changeTerms(terms, { commission_amount: "5000" }).commission_amount).toBe("5000");
  });

  it("asks for the salary again when another type pays by the hour", () => {
    const type = { country: null, compensation: [], documents: [] };
    const types = [
      { ...type, name: "Full Time", placement_type: "permanent" as const, pay_period: "year" as const },
      { ...type, name: "Hourly", placement_type: "contract" as const, pay_period: "hour" as const },
    ];
    const yearly = { ...terms, employment_type: "Full Time", pay_period: "year" };
    const hourly = changeTerms(yearly, { employment_type: "Hourly" }, types);
    expect(hourly).toMatchObject({ placement_type: "contract", pay_period: "hour", salary: "" });
    expect(changeTerms(yearly, { employment_type: "Full Time" }, types).salary).toBe("1200000");
  });

  it("asks for a reason only when a placement ended, and shows pay only to those who may see it", () => {
    const names = (values: FormValues, seesPay = true) => placementFields(values, seesPay).map(({ name }) => name);
    expect(names({ status: "terminated" })).toContain("termination_reason");
    expect(names({ status: "active" })).not.toContain("termination_reason");
    expect(names({ status: "active" }, false)).not.toContain("salary");
    expect(names({ ...terms, status: "active" })).not.toContain("billing_rate");
  });
});

describe("a candidate whose resume names no email address", () => {
  const candidate = { id: "1", candidate_id: "CAND-1", created_at: "", updated_at: "" } as CandidateProfile;
  const user = { id: "2", status: "active", created_at: "" };
  const draft = { ...candidate, user: { ...user, email: null }, phone: "+91 98220 11223", experience_years: 0 };
  const whole = { ...draft, user: { ...user, email: "ivo@example.com" } };
  const names = (one: CandidateProfile) => editFieldsOf(one).map(({ name }) => name);

  it("is a draft, and only then the address can be typed in", () => {
    expect([isDraft(draft), isDraft(whole), isDraft(candidate)]).toEqual([true, false, false]);
    expect(names(draft)).toContain("email");
    expect(names(whole)).not.toContain("email");
    // Other details can be saved while the address is still unknown.
    expect(
      findProblem(
        editFieldsOf(draft),
        toFormValues(editFieldsOf(draft), { ...draft, first_name: "Ivo", availability_status: "available" }),
      ),
    ).toBeUndefined();
  });

  it("says what else the resume left out", () => {
    expect(missingOn(draft)).toEqual(["Email", "Location"]);
    expect(missingOn(whole)).toEqual(["Location"]);
  });
});
