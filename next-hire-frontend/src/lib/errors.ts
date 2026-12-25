import { isAxiosError } from "axios";

interface ServerError {
  message?: string;
  errors?: { message?: string }[];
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
