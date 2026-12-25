// The database has no columns for these, so they are kept as "Label: value"
// lines at the end of the external description.
export const DESCRIPTION_LINES = {
  taxTerms: "Tax Terms",
  paymentTerms: "Payment Terms",
  expensePaid: "Expenses Paid",
  spokenLanguages: "Spoken Languages",
  documentsRequired: "Required Documents",
  clientJobId: "Client Job ID",
} as const;

type DescriptionLine = keyof typeof DESCRIPTION_LINES;
export const LINE_KEYS = Object.keys(DESCRIPTION_LINES) as DescriptionLine[];

const lineOf = (label: string) => new RegExp(`^[ \\t]*${label}:[ \\t]*(.*)$\\n?`, "mi");

/** Takes the labelled lines out of a stored external description. */
export const splitExternalDescription = (stored: string) => {
  const lines: Partial<Record<DescriptionLine, string>> = {};
  let text = stored;
  for (const key of LINE_KEYS) {
    const match = text.match(lineOf(DESCRIPTION_LINES[key]));
    if (!match) continue;
    lines[key] = match[1].trim();
    text = text.replace(match[0], "");
  }
  // Older jobs also have the contact here. It has its own field now.
  text = text.replace(lineOf("Client Contact"), "");
  return { text: text.replace(/\n{3,}/g, "\n\n").trim(), lines };
};

/** What candidates and vendors read. The internal description is never shown to them. */
export const publicDescription = (job: { external_description?: string | null }): string =>
  splitExternalDescription(job.external_description ?? "").text;
