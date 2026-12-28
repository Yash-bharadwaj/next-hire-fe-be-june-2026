import { findPhoneProblem } from "@/lib/phone";

/** What a company says about itself. Empty is what it leaves out. */
export interface CompanyDetails {
  name: string;
  industry: string;
  size: string;
  website: string;
  phone: string;
  country: string;
  state: string;
  city: string;
  address: string;
  postal_code: string;
  tax_id: string;
}

export const NO_DETAILS: CompanyDetails = {
  name: "",
  industry: "",
  size: "",
  website: "",
  phone: "",
  country: "",
  state: "",
  city: "",
  address: "",
  postal_code: "",
  tax_id: "",
};

const INDUSTRIES = [
  "Staffing and Recruiting",
  "Technology",
  "Healthcare",
  "Finance",
  "Manufacturing",
  "Retail",
  "Consulting",
  "Education",
  "Construction",
  "Hospitality",
  "Logistics",
  "Other",
];
export const INDUSTRY_OPTIONS = INDUSTRIES.map((name) => ({ value: name, label: name }));

/** As the server knows them. */
export const SIZE_OPTIONS = ["1-10", "11-50", "51-200", "201-500", "501+"].map((size) => ({
  value: size,
  label: `${size} people`,
}));

const WEBSITE = /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(:\d+)?(\/\S*)?$/i;

/** What is wrong with the details of a company, per field. */
export const findCompanyErrors = (details: CompanyDetails, required: (keyof CompanyDetails)[]) => {
  const errors: Partial<Record<keyof CompanyDetails, string>> = {};
  for (const name of required) if (!details[name].trim()) errors[name] = "Required";
  if (details.website.trim() && !WEBSITE.test(details.website.trim()))
    errors.website = "Enter a website, such as acme.com";
  const phone = details.phone && findPhoneProblem(details.phone);
  if (phone) errors.phone = phone;
  return errors;
};
