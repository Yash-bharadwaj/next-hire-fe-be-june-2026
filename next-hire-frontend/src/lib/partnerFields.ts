import type { RecordList, RecordRow } from "@/hooks/useRecordEdit";
import { statusOptions } from "@/lib/status";
import { toServerValues, type FormField } from "@/lib/valueForm";
import {
  businessPartnerService,
  type BusinessPartnerContact,
  type CreateBusinessPartnerContactRequest,
} from "@/services/businessPartnerService";

const SIZES = ["startup", "small", "medium", "large", "enterprise"].map((value) => ({
  value,
  label: value[0].toUpperCase() + value.slice(1),
}));

const SOURCES = (
  ["referral", "website", "cold_call", "trade_show", "linkedin", "email_campaign", "other"] as const
).map((value) => ({ value, label: businessPartnerService.getSourceLabel(value) }));

const PRIORITIES = statusOptions("priority").filter(({ value }) => ["low", "medium", "high"].includes(value));

const COMPANY: FormField[] = [
  { name: "name", label: "Company Name", required: true },
  { name: "website", label: "Website", placeholder: "https://acme.com" },
  { name: "domain", label: "Domain", placeholder: "acme.com" },
  { name: "industry", label: "Industry" },
  { name: "company_size", label: "Company Size", type: "select", options: SIZES },
  { name: "annual_revenue", label: "Annual Revenue ($)", type: "number" },
  { name: "tax_id", label: "Tax ID" },
  { name: "source", label: "Source", type: "select", options: SOURCES },
  { name: "address1", label: "Address Line 1" },
  { name: "address2", label: "Address Line 2" },
  { name: "country", label: "Country", type: "country" },
  { name: "state", label: "State", type: "state" },
  { name: "city", label: "City", type: "city" },
  { name: "postal_code", label: "Postal Code" },
];

const RELATIONSHIP: FormField[] = [
  { name: "primary_email", label: "Email", type: "email", placeholder: "contact@acme.com" },
  { name: "primary_phone", label: "Phone", type: "phone" },
  { name: "status", label: "Status", type: "select", options: statusOptions("partner") },
  { name: "priority", label: "Priority", type: "select", options: PRIORITIES },
  { name: "is_client", label: "Client", type: "check" },
  { name: "is_lead", label: "Lead", type: "check" },
  { name: "is_vendor", label: "Vendor", type: "check" },
  { name: "notes", label: "Notes", type: "multiline" },
];

export const PARTNER_FIELDS = [...COMPANY, ...RELATIONSHIP];
export const COMPANY_NAMES = COMPANY.map(({ name }) => name);
export const RELATIONSHIP_NAMES = RELATIONSHIP.map(({ name }) => name);

/** The people at a business partner. */
export const CONTACT_LIST: RecordList = {
  noun: "contact",
  fields: [
    { name: "name", label: "Name", required: true, placeholder: "e.g. Jane Doe" },
    { name: "title", label: "Title", placeholder: "e.g. Head of Talent" },
    { name: "email", label: "Email", type: "email", placeholder: "jane@client.com" },
    { name: "phone", label: "Phone", placeholder: "(555) 123-4567" },
    { name: "is_primary", label: "Primary Contact", type: "check" },
    { name: "comments", label: "Comments", type: "multiline", rows: 2, placeholder: "Notes about this contact..." },
  ],
};

/** Contacts have addresses of their own on the server, so each one that differs is saved by itself. */
export const saveContacts = async (partnerId: string, before: BusinessPartnerContact[], now: RecordRow[]) => {
  const toRequest = (contact: RecordRow) =>
    toServerValues(CONTACT_LIST.fields, contact) as unknown as CreateBusinessPartnerContactRequest;
  const isSame = (contact: BusinessPartnerContact, request: CreateBusinessPartnerContactRequest) =>
    (Object.keys(request) as (keyof CreateBusinessPartnerContactRequest)[]).every(
      (name) => (contact[name] ?? null) === request[name],
    );
  // What doesn't work stops the rest, so the ones to delete come last.
  for (const row of now) {
    const known = before.find(({ id }) => id === row.id);
    const request = toRequest(row);
    if (!known) await businessPartnerService.createContact(partnerId, request);
    else if (!isSame(known, request)) await businessPartnerService.updateContact(partnerId, known.id, request);
  }
  for (const contact of before)
    if (!now.some(({ id }) => id === contact.id)) await businessPartnerService.deleteContact(partnerId, contact.id);
};
