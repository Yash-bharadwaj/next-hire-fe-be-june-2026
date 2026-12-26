import { PROBLEMS } from "../../automations/problems";
import { decrypt, encrypt } from "../../automations/secrets";
import { createError } from "../../middleware/errorHandler";
import { CalendarAccount, CalendarEntry } from "../../models";
import {
  askWhenBusy,
  endAccess,
  finishSignIn,
  isGoogleSetUp,
  newVerifier,
  renewAccess,
  signInAddress,
  type Answer,
} from "./google";

/** Signing in at Google, and what lets us in afterwards. */

const SIGN_IN_TAKES = 10 * 60_000;
const EARLY = 60_000;

/** Passes for an hour, until shortly before they end. The key is the stored token, so a new sign-in gets a new one. */
const passes = new Map<string, { token: string; until: number }>();

export const findAccount = (user_id: string) => CalendarAccount.findOne({ where: { user_id } });

/** Whether the app may use it now. */
export const isSignedIn = (account?: CalendarAccount | null): account is CalendarAccount & { refresh_token: string } =>
  isGoogleSetUp() && !!account?.refresh_token;

const assertSetUp = () => {
  if (!isGoogleSetUp()) throw createError("Google Calendar isn't set up for this app yet", 409);
};

/**
 * Where to send the person. The state comes back with them: it is sealed, so it
 * can hold the secret, and it only works for the one who started.
 */
export const startSignIn = async (userId: string) => {
  assertSetUp();
  const verifier = newVerifier();
  const state = encrypt(JSON.stringify({ userId, verifier, until: Date.now() + SIGN_IN_TAKES }));
  return signInAddress(state, verifier, (await findAccount(userId))?.email);
};

const readState = (state: string, userId: string): string => {
  try {
    const { userId: starter, verifier, until } = JSON.parse(decrypt(state));
    if (starter === userId && until > Date.now()) return verifier;
  } catch {
    // Made up or cut off, which is told like one that is too old.
  }
  throw createError("This sign-in took too long or was started by someone else. Connect Google Calendar again.", 400);
};

export const connectAccount = async (userId: string, code: string, state: string) => {
  assertSetUp();
  const answer = await finishSignIn(code, readState(state, userId));
  if (answer.problem) throw createError("Google didn't accept the sign-in. Connect Google Calendar again.", 400);
  const { refresh_token, email, hasAllRights } = answer.value;
  if (!refresh_token || !hasAllRights) {
    if (refresh_token) await endAccess(refresh_token);
    throw createError("Both boxes on Google's page have to be ticked. Connect Google Calendar again.", 400);
  }
  const account = await findAccount(userId);
  const values = { email, refresh_token: encrypt(refresh_token), problem: null };
  if (!account) return CalendarAccount.create({ user_id: userId, ...values });
  // What is in the calendar of another Google account can't be followed from this one.
  if (account.email !== email) await CalendarEntry.destroy({ where: { account_id: account.id } });
  return account.update(values);
};

/** Interviews stay in the calendar, and are found again when the person comes back. */
export const disconnectAccount = async (userId: string) => {
  const account = await findAccount(userId);
  if (!account) return;
  const { refresh_token } = account;
  await account.update({ refresh_token: null, problem: null });
  if (!refresh_token) return;
  passes.delete(refresh_token);
  // Ours is gone either way, so a failure at Google changes nothing for the person.
  await endAccess(decrypt(refresh_token));
};

const passOf = async (stored: string): Promise<Answer<string>> => {
  const known = passes.get(stored);
  if (known && known.until > Date.now()) return { value: known.token };
  const answer = await renewAccess(decrypt(stored));
  if (answer.problem) return answer;
  const { access_token: token, expires_in } = answer.value;
  passes.set(stored, { token, until: Date.now() + expires_in * 1000 - EARLY });
  return { value: token };
};

/** Does something with the calendar of a person, and remembers on the account how that went. */
export const withCalendar = async <T>(
  account: CalendarAccount & { refresh_token: string },
  work: (token: string) => Promise<Answer<T>>,
): Promise<Answer<T>> => {
  const { refresh_token } = account;
  const attempt = async () => {
    const pass = await passOf(refresh_token);
    return pass.problem ? pass : work(pass.value);
  };
  let answer = await attempt();
  if (answer.problem && answer.status === 401 && passes.delete(refresh_token)) answer = await attempt();

  const code = answer.problem?.code;
  if (code === "calendar_signed_out") {
    // Only if the person hasn't signed in again in the meantime.
    const where = { id: account.id, refresh_token };
    await CalendarAccount.update({ refresh_token: null, problem: code }, { where });
  } else if (!code) {
    await account.update({ last_used_at: new Date(), problem: null });
  } else if (!PROBLEMS[code].passes && code !== "not_found" && code !== "gone" && answer.status !== 409) {
    await account.update({ problem: code });
  }
  return answer;
};

/** When someone is busy. Undefined without a calendar, or when it doesn't answer. */
export const busyTimesOf = async (userId: string, from: Date, to: Date) => {
  const account = await findAccount(userId);
  if (!isSignedIn(account)) return undefined;
  const answer = await withCalendar(account, (token) => askWhenBusy(token, from, to));
  return answer.problem ? undefined : answer.value;
};
