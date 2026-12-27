import type { User } from "../../models";

export const USE_FIELDS = ["last_login_at", "email_verified_at", "created_at"] as const;

/**
 * Whether somebody uses an account: they have signed in, or confirmed the email
 * later on. One that came with a candidate a recruiter added counts as
 * confirmed from the start. Load the account with USE_FIELDS.
 */
export const usesAccount = ({
  last_login_at,
  email_verified_at,
  created_at,
}: Pick<User, (typeof USE_FIELDS)[number]>): boolean =>
  !!last_login_at || (!!email_verified_at && email_verified_at.getTime() - created_at.getTime() > 60_000);
