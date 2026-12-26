import { publicDescription, splitExternalDescription } from "@/lib/jobDescription";
import { describe, expect, it } from "vitest";
import { EMPTY_JOB_FORM, jobFormSchema, toJobForm, toJobRequest } from "@/components/job-form/jobForm";
import { changeTerms, placementFields } from "@/lib/placementFields";
import { findMissing, toFormValues, toServerValues, type FormField, type FormValues } from "@/lib/valueForm";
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
    };
    expect(toJobForm(toJobRequest(filled) as Job)).toEqual(filled);
  });

  it("takes the labelled lines out of the external description", () => {
    const { text, lines } = splitExternalDescription("Hello\n\nTax Terms: W2\nClient Contact: Someone");
    expect(text).toBe("Hello");
    expect(lines).toEqual({ taxTerms: "W2" });
  });

  it("shows candidates only the external description", () => {
    expect(publicDescription({ external_description: "Hello\n\nExpenses Paid: No" })).toBe("Hello");
    expect(publicDescription({ external_description: "Expenses Paid: No" })).toBe("");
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

  it("asks for a reason only when a placement ended, and shows pay only to those who may see it", () => {
    const names = (values: FormValues, seesPay = true) => placementFields(values, seesPay).map(({ name }) => name);
    expect(names({ status: "terminated" })).toContain("termination_reason");
    expect(names({ status: "active" })).not.toContain("termination_reason");
    expect(names({ status: "active" }, false)).not.toContain("salary");
    expect(names({ ...terms, status: "active" })).not.toContain("billing_rate");
  });
});
