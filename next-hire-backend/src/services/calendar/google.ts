import { createHash, randomBytes } from "node:crypto";
import { sendRequest } from "../../automations/sendWebhook";
import type { RunProblem } from "../../automations/types";
import { appUrl } from "../../utils/appUrl";

/** Everything that is said to Google, and nothing about interviews. */

/** Another host stands in for Google in the tests, never on the live server. */
const at = (address: string) => {
  const standIn = process.env.NODE_ENV !== "production" && process.env.GOOGLE_BASE_URL;
  return standIn ? standIn + new URL(address).pathname : address;
};

const CALENDAR = "https://www.googleapis.com/calendar/v3";

/** Changing events only in calendars of their own, and seeing when they are busy, not with what. */
const RIGHTS = ["calendar.events.owned", "calendar.freebusy"].map((name) => `https://www.googleapis.com/auth/${name}`);

const client = () => {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret } = process.env;
  return id && secret ? { id, secret } : undefined;
};

/** Whether whoever runs the app gave it a Google project. */
export const isGoogleSetUp = () => !!client();

/** The page of the app that Google sends people back to. It has to be allowed in the Google project. */
export const returnAddress = () => `${appUrl()}/dashboard/connect/google`;

export type Answer<T> =
  { value: T; problem?: undefined; status?: undefined } | { value?: undefined; problem: RunProblem; status?: number };

const ask = async <T>(
  method: string,
  address: string,
  { token, json, form }: { token?: string; json?: unknown; form?: Record<string, string> } = {},
): Promise<Answer<T>> => {
  const { attempt, fullAnswer = "" } = await sendRequest(
    address,
    {
      method,
      headers: {
        accept: "application/json",
        ...(token && { authorization: `Bearer ${token}` }),
        ...(json !== undefined && { "content-type": "application/json" }),
        ...(form && { "content-type": "application/x-www-form-urlencoded" }),
      },
      body: form ? new URLSearchParams(form).toString() : json === undefined ? undefined : JSON.stringify(json),
    },
    { needsAnswer: true },
  );
  let answer: unknown;
  try {
    answer = fullAnswer ? JSON.parse(fullAnswer) : undefined;
  } catch {
    // An answer in words is only of use as the detail below.
  }
  if (!attempt.problem) return { value: answer as T };
  const { error, error_description } = (answer ?? {}) as {
    error?: string | { message?: string };
    error_description?: string;
  };
  if (error === "invalid_grant") return { problem: { code: "calendar_signed_out" }, status: attempt.status };
  const detail = error_description ?? (typeof error === "object" ? error?.message : error) ?? attempt.problem.detail;
  // Google says "too many" with this status too.
  const isTooMany = attempt.status === 403 && /rate.?limit|quota/i.test(fullAnswer);
  return { problem: { code: isTooMany ? "too_many" : attempt.problem.code, detail }, status: attempt.status };
};

/** A secret that only the one who started the sign-in can show at its end (PKCE). */
export const newVerifier = () => randomBytes(32).toString("base64url");

export const signInAddress = (state: string, verifier: string, email?: string) => {
  const url = new URL(at("https://accounts.google.com/o/oauth2/v2/auth"));
  const values = {
    client_id: client()!.id,
    redirect_uri: returnAddress(),
    response_type: "code",
    scope: ["openid", "email", ...RIGHTS].join(" "),
    // Together these give a token that works while the person isn't there.
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    ...(email && { login_hint: email }),
  };
  Object.entries(values).forEach(([name, value]) => url.searchParams.set(name, value));
  return url.toString();
};

interface Tokens {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
}

const askForTokens = (form: Record<string, string>) =>
  ask<Tokens>("POST", at("https://oauth2.googleapis.com/token"), {
    form: { client_id: client()!.id, client_secret: client()!.secret, ...form },
  });

/** It comes straight from Google, so its signature needs no check. */
const emailIn = (idToken = "") => {
  try {
    return String(JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString()).email ?? "");
  } catch {
    return "";
  }
};

/** Ends the sign-in. People can leave out a right on Google's page, so it says whether all are there. */
export const finishSignIn = async (
  code: string,
  verifier: string,
): Promise<Answer<{ refresh_token?: string; email: string; hasAllRights: boolean }>> => {
  const answer = await askForTokens({
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    redirect_uri: returnAddress(),
  });
  if (answer.problem) return answer;
  const { refresh_token, id_token, scope = "" } = answer.value;
  const given = scope.split(" ");
  return {
    value: { refresh_token, email: emailIn(id_token), hasAllRights: RIGHTS.every((one) => given.includes(one)) },
  };
};

export const renewAccess = (refresh_token: string) => askForTokens({ grant_type: "refresh_token", refresh_token });

/** Ends our access at Google too, not only here. */
export const endAccess = (token: string) =>
  ask("POST", at("https://oauth2.googleapis.com/revoke"), { form: { token } });

/** The parts of a Google event that the app writes and reads. */
export interface GoogleEvent {
  id?: string;
  status?: "confirmed";
  summary: string;
  description: string;
  location: string;
  start: { dateTime: string };
  end: { dateTime: string };
  source: { title: string; url: string };
  hangoutLink?: string;
  conferenceData?: unknown;
}

const events = (id = "") => at(`${CALENDAR}/calendars/primary/events${id && `/${id}`}`);

export const addEvent = (token: string, event: GoogleEvent, withMeet: boolean) =>
  ask<GoogleEvent>("POST", `${events()}?conferenceDataVersion=1`, {
    token,
    json: {
      ...event,
      ...(withMeet && {
        conferenceData: { createRequest: { requestId: event.id, conferenceSolutionKey: { type: "hangoutsMeet" } } },
      }),
    },
  });

export const readEvent = (token: string, id: string) => ask<GoogleEvent>("GET", events(id), { token });

/** What isn't named stays as it is, such as notes that the person added in Google. */
export const changeEvent = (token: string, id: string, event: GoogleEvent, withoutMeet: boolean) =>
  ask<GoogleEvent>("PATCH", `${events(id)}?conferenceDataVersion=1`, {
    token,
    json: { ...event, ...(withoutMeet && { conferenceData: null }) },
  });

export const removeEvent = (token: string, id: string) => ask("DELETE", events(id), { token });

export interface Span {
  start: string;
  end: string;
}

export const askWhenBusy = async (token: string, from: Date, to: Date): Promise<Answer<Span[]>> => {
  const answer = await ask<{ calendars?: { primary?: { busy?: Span[] } } }>("POST", at(`${CALENDAR}/freeBusy`), {
    token,
    json: { timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id: "primary" }] },
  });
  return answer.problem ? answer : { value: answer.value?.calendars?.primary?.busy ?? [] };
};
