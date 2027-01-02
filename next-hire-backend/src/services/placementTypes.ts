import type { Transaction } from "sequelize";
import { currentCompany } from "../config/company";
import { Company, type Job } from "../models";
import type { CompensationItem, PlacementType } from "../models/placementParts";
import { createError, createFieldError } from "../utils/appError";
import { DEFAULT_COUNTRY } from "../utils/country";

/*
 * The kinds of employment of a company: what the pay is made of, and which
 * documents are needed before someone starts. Whoever edits the company profile
 * designs them in Settings. Until then a company has the usual ones.
 */

const earns = (name: string, percent?: number): CompensationItem =>
  percent
    ? { name, kind: "earning", basis: "percent", value: percent }
    : { name, kind: "earning", basis: "amount", value: null };
const takesOff = (name: string, percent?: number): CompensationItem => ({ ...earns(name, percent), kind: "deduction" });
const employerPays = (name: string, percent?: number): CompensationItem => ({
  ...earns(name, percent),
  kind: "employer",
});
const needs = (...names: string[]) => names.map((name) => ({ name, required: true }));
const mayHave = (...names: string[]) => names.map((name) => ({ name, required: false }));

const INDIA = "India";

/** What a company starts with. The rules of a country change, so the percentages are for the company to check. */
export const USUAL_TYPES: PlacementType[] = [
  {
    name: "Full Time - India",
    placement_type: "permanent",
    country: INDIA,
    pay_period: "year",
    compensation: [
      earns("Basic", 40),
      earns("HRA", 20),
      earns("Special Allowance"),
      earns("Performance Bonus"),
      employerPays("Employer PF"),
      employerPays("Gratuity"),
      takesOff("Employee PF"),
      takesOff("Professional Tax"),
      takesOff("Income Tax (TDS)"),
    ],
    documents: [
      ...needs("Signed Offer Letter", "PAN Card", "Aadhaar Card", "Bank Account Details", "Education Certificates"),
      ...needs("Relieving Letter", "Last 3 Payslips"),
      ...mayHave("Passport", "Form 16"),
    ],
  },
  {
    name: "Full Time (W2) - USA",
    placement_type: "permanent",
    country: DEFAULT_COUNTRY,
    pay_period: "year",
    compensation: [
      earns("Base Salary", 100),
      earns("Annual Bonus"),
      earns("Sign-On Bonus"),
      employerPays("Health Insurance"),
      employerPays("401(k) Match"),
      takesOff("Federal Tax"),
      takesOff("State Tax"),
    ],
    documents: [
      ...needs("Signed Offer Letter", "Form W-4", "Form I-9", "Proof of Work Authorization", "Direct Deposit Form"),
      ...mayHave("Background Check Consent", "Benefits Enrollment Form"),
    ],
  },
  {
    name: "Contract - India",
    placement_type: "contract",
    country: INDIA,
    pay_period: "month",
    compensation: [earns("Contract Fee", 100), earns("Travel Allowance"), takesOff("TDS")],
    documents: [
      ...needs("Signed Contract", "PAN Card", "Bank Account Details", "Non-Disclosure Agreement"),
      ...mayHave("GST Certificate"),
    ],
  },
  {
    name: "Contract (W2) - USA",
    placement_type: "contract",
    country: DEFAULT_COUNTRY,
    pay_period: "hour",
    compensation: [earns("Hourly Rate", 100), earns("Overtime Rate"), earns("Per Diem"), employerPays("Payroll Taxes")],
    documents: needs("Signed Contract", "Form W-4", "Form I-9", "Proof of Work Authorization", "Direct Deposit Form"),
  },
  {
    name: "Contract (1099) - USA",
    placement_type: "contract",
    country: DEFAULT_COUNTRY,
    pay_period: "hour",
    compensation: [earns("Hourly Rate", 100), earns("Expenses")],
    documents: [
      ...needs("Signed Contractor Agreement", "Form W-9", "Bank Account Details", "Non-Disclosure Agreement"),
      ...mayHave("Certificate of Insurance"),
    ],
  },
  {
    name: "Contract (C2C) - USA",
    placement_type: "contract",
    country: DEFAULT_COUNTRY,
    pay_period: "hour",
    compensation: [earns("Hourly Rate", 100)],
    documents: needs(
      "Master Service Agreement",
      "Purchase Order",
      "Form W-9 of the Company",
      "Certificate of Incorporation",
      "Certificate of Insurance",
      "Proof of Work Authorization",
    ),
  },
];

const KINDS = ["earning", "deduction", "employer"] as const;
const BASES = ["amount", "percent"] as const;
const PERIODS = ["hour", "month", "year"] as const;
const PLACEMENT_TYPES = ["permanent", "contract", "temporary", "temp_to_perm"] as const;
const DOCUMENT_STATES = ["missing", "received", "approved", "not_needed"] as const;

const MOST_TYPES = 50;
const MOST_LINES = 60;
const LONGEST_NAME = 120;

type Given = Record<string, unknown>;

const oneOf = <T extends string>(options: readonly T[], value: unknown, usual: T): T =>
  options.find((option) => option === value) ?? usual;

const listOf = (value: unknown, field: string, what: string, most: number): Given[] => {
  if (!Array.isArray(value) || value.some((one) => typeof one !== "object" || one === null))
    throw createFieldError(field, `${what} must be a list`);
  if (value.length > most) throw createFieldError(field, `${what} can have ${most} entries at most`);
  return value;
};

const nameOf = (value: unknown, field: string, what: string) => {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name) throw createFieldError(field, `Every ${what} needs a name`);
  if (name.length > LONGEST_NAME) throw createFieldError(field, `${name.slice(0, 30)}… is too long for a name`);
  return name;
};

const assertOnce = (names: string[], field: string) => {
  const known = new Set<string>();
  for (const name of names) {
    if (known.has(name.toLowerCase())) throw createFieldError(field, `${name} is in the list twice`);
    known.add(name.toLowerCase());
  }
};

/** What pay is made of, as it can be kept. */
export const readCompensation = (given: unknown): CompensationItem[] => {
  const items = listOf(given ?? [], "compensation", "The compensation", MOST_LINES).map((item) => {
    const basis = oneOf(BASES, item.basis, "amount");
    const isEmpty = item.value === null || item.value === undefined || item.value === "";
    const value = isEmpty ? null : Number(item.value);
    const name = nameOf(item.name, "compensation", "line of the compensation");
    if (value !== null && !(value >= 0 && value <= (basis === "percent" ? 1000 : 9_999_999_999)))
      throw createFieldError("compensation", `${name} needs a number that isn't below zero`);
    return { name, kind: oneOf(KINDS, item.kind, "earning"), basis, value };
  });
  assertOnce(
    items.map(({ name }) => name),
    "compensation",
  );
  return items;
};

const readDocuments = (given: unknown, field: string) => {
  const documents = listOf(given ?? [], field, "The documents", MOST_LINES).map((document) => ({
    name: nameOf(document.name, field, "document"),
    required: document.required !== false,
    status: document.status,
  }));
  assertOnce(
    documents.map(({ name }) => name),
    field,
  );
  return documents;
};

/** The documents of one placement, with how far each one is. */
export const readOnboardingDocuments = (given: unknown) =>
  readDocuments(given, "onboarding_documents").map(({ status, ...document }) => ({
    ...document,
    status: oneOf(DOCUMENT_STATES, status, "missing"),
  }));

export const readPayPeriod = (given: unknown) => (given ? oneOf(PERIODS, given, "year") : null);

const readTypes = (given: unknown): PlacementType[] => {
  const types = listOf(given, "placement_types", "The placement types", MOST_TYPES).map((type) => ({
    name: nameOf(type.name, "placement_types", "placement type"),
    placement_type: oneOf(PLACEMENT_TYPES, type.placement_type, "permanent"),
    country: typeof type.country === "string" && type.country.trim() ? type.country.trim().slice(0, 100) : null,
    pay_period: oneOf(PERIODS, type.pay_period, "year"),
    compensation: readCompensation(type.compensation),
    documents: readDocuments(type.documents, "documents").map(({ name, required }) => ({ name, required })),
  }));
  assertOnce(
    types.map(({ name }) => name),
    "placement_types",
  );
  return types;
};

const ownCompany = async (transaction?: Transaction) => {
  const current = currentCompany();
  return current && (await Company.findByPk(current.id, { transaction }));
};

/** The kinds of employment of the company that this is done for. */
export const listPlacementTypes = async (transaction?: Transaction): Promise<PlacementType[]> =>
  (await ownCompany(transaction))?.placement_types ?? USUAL_TYPES;

export const savePlacementTypes = async (given: unknown): Promise<PlacementType[]> => {
  const company = await ownCompany();
  if (!company) throw createError("You don't belong to a company", 409);
  const types = readTypes(given);
  await company.update({ placement_types: types });
  return types;
};

/** What a new placement starts with: the kind of employment that fits its job, when there is one. */
export const startWithType = async (
  job: Pick<Job, "country" | "tax_terms">,
  placement_type: PlacementType["placement_type"],
  transaction?: Transaction,
  chosen?: string | null,
) => {
  const types = await listPlacementTypes(transaction);
  const fitting = types.filter(
    (type) => type.placement_type === placement_type && (!type.country || type.country === job.country),
  );
  const terms = job.tax_terms?.toLowerCase();
  const named = terms && fitting.find(({ name }) => /\((.+)\)/.exec(name)?.[1].toLowerCase() === terms);
  const type = types.find(({ name }) => name === chosen) ?? (named || fitting[0]);
  if (!type) return {};
  return {
    employment_type: type.name,
    pay_period: type.pay_period,
    compensation: type.compensation,
    onboarding_documents: readOnboardingDocuments(type.documents),
  };
};
