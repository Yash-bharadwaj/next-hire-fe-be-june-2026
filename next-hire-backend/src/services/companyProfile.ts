import type { Viewer } from "../access/viewer";
import { Company } from "../models";
import { COMPANY_DETAILS, type CompanyDetails } from "../models/Company";
import { createError } from "../utils/appError";
import { normalizeUrl } from "../utils/normalizeUrl";

/** What was sent of a company, ready to be saved: without anything else, and with nothing for what is empty. */
export const readDetails = (given: Record<string, unknown> | undefined): CompanyDetails => {
  const details = Object.fromEntries(COMPANY_DETAILS.map((name) => [name, given?.[name] || null])) as CompanyDetails;
  return { ...details, website: normalizeUrl(details.website) ?? null };
};

const ownCompany = async ({ company }: Viewer) => {
  const own = company && (await Company.findByPk(company.id));
  if (!own) throw createError("You don't belong to a company", 409);
  return own;
};

const shown = (company: Company) => ({
  id: company.id,
  name: company.name,
  ...(Object.fromEntries(COMPANY_DETAILS.map((name) => [name, company[name] ?? null])) as CompanyDetails),
});

export const getOwnCompany = async (viewer: Viewer) => shown(await ownCompany(viewer));

export const changeOwnCompany = async (viewer: Viewer, given: Record<string, unknown>) => {
  const company = await ownCompany(viewer);
  return shown(await company.update({ name: String(given.name), ...readDetails(given) }));
};
