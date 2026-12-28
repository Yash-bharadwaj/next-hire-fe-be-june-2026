import { isAxiosError } from "axios";

interface ServerError {
  message?: string;
  errors?: { field?: string; message?: string }[];
}

/** The HTTP status of a refused request, such as 403 or 404. */
export const getErrorStatus = (error: unknown) => (isAxiosError(error) ? error.response?.status : undefined);

/** Why something failed, in words for the person: the server's reason, or `fallback` when it gave none. */
export const getErrorMessage = (error: unknown, fallback: string): string => {
  if (isAxiosError<ServerError>(error)) {
    // Without an answer from the server, axios only has technical text.
    const reply = error.response?.data;
    return reply?.errors?.[0]?.message || reply?.message || fallback;
  }
  return error instanceof Error && error.message ? error.message : fallback;
};

/** What the server said about single fields of a form, to show it there. */
export const getFieldErrors = (error: unknown): Record<string, string> => {
  const errors = isAxiosError<ServerError>(error) ? (error.response?.data?.errors ?? []) : [];
  return Object.fromEntries(errors.flatMap(({ field, message }) => (field && message ? [[field, message]] : [])));
};
