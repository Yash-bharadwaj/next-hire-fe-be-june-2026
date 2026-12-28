/** What candidates and vendors read. The internal description is never shown to them. */
export const publicDescription = (job: { external_description?: string | null }): string =>
  job.external_description?.trim() ?? "";
