/** Links to a page that opens for editing end with this. */
export const EDIT_PARAM = "edit";

/** Small and alone in this file, because the first page that anybody loads needs it too. */
export const editLink = (path: string) => `${path}?${EDIT_PARAM}=true`;
