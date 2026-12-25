import type { AutomationConnection } from "../models";
import { decrypt } from "./secrets";
import { sendRequest } from "./sendWebhook";
import type { RunProblem, SignIn } from "./types";

/** What goes along with a message, so that the receiving system knows us. */
export interface Pass {
  headers: Record<string, string>;
  query: Record<string, string>;
}

type ClientSignIn = Extract<SignIn, { type: "client" }>;

/** Passes that a system gave out, until shortly before they end. */
const passes = new Map<string, { token: string; until: number }>();
const EARLY = 60_000;
const USUAL_SECONDS = 300;

const passKey = ({ token_url, client_id, scope = "" }: ClientSignIn, stored: string) =>
  [token_url, client_id, scope, stored].join(" ");

const buyPass = async (signIn: ClientSignIn, stored: string): Promise<string | { problem: RunProblem }> => {
  const key = passKey(signIn, stored);
  const known = passes.get(key);
  if (known && known.until > Date.now()) return known.token;
  passes.delete(key);

  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: signIn.client_id,
    client_secret: decrypt(stored),
    ...(signIn.scope && { scope: signIn.scope }),
  });
  const { attempt, fullAnswer = "" } = await sendRequest(
    signIn.token_url,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: body.toString(),
    },
    { needsAnswer: true },
  );
  if (attempt.problem) {
    return { problem: { code: "sign_in_failed", detail: attempt.problem.detail ?? attempt.problem.code } };
  }
  try {
    const { access_token: token, expires_in: seconds } = JSON.parse(fullAnswer);
    if (typeof token !== "string" || !token) throw new Error("no token");
    const lasts = (Number(seconds) || USUAL_SECONDS) * 1000;
    passes.set(key, { token, until: Date.now() + Math.max(0, lasts - EARLY) });
    return token;
  } catch {
    return { problem: { code: "sign_in_failed", detail: "The answer had no access_token" } };
  }
};

/** Signs in the way the connection says. */
export const signInAt = async ({
  sign_in: signIn,
  secret,
}: AutomationConnection): Promise<Pass | { problem: RunProblem }> => {
  const pass: Pass = { headers: {}, query: {} };
  if (!signIn || signIn.type === "none" || !secret) return pass;
  switch (signIn.type) {
    case "header":
      return { ...pass, headers: { [signIn.name]: decrypt(secret) } };
    case "query":
      return { ...pass, query: { [signIn.name]: decrypt(secret) } };
    case "bearer":
      return { ...pass, headers: { authorization: `Bearer ${decrypt(secret)}` } };
    case "basic": {
      const both = Buffer.from(`${signIn.username}:${decrypt(secret)}`).toString("base64");
      return { ...pass, headers: { authorization: `Basic ${both}` } };
    }
    case "client": {
      const token = await buyPass(signIn, secret);
      return typeof token === "string" ? { ...pass, headers: { authorization: `Bearer ${token}` } } : token;
    }
  }
};

/** Forgets a pass that the system refused before its time. Says whether there was one. */
export const forgetPass = ({ sign_in: signIn, secret }: AutomationConnection): boolean =>
  signIn?.type === "client" && !!secret && passes.delete(passKey(signIn, secret));

export const withQuery = (address: string, query: Record<string, string>): string => {
  const url = new URL(address);
  Object.entries(query).forEach(([name, value]) => url.searchParams.append(name, value));
  return url.toString();
};
