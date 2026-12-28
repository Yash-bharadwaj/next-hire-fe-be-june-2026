import isEmail from "validator/lib/isEmail";

/** An address that an email can go to, as we keep it. "name (at) mail.com" is none. */
export const readEmailAddress = (value: unknown): string | undefined => {
  const written = typeof value === "string" ? value.trim().toLowerCase() : "";
  return written && isEmail(written) ? written : undefined;
};
