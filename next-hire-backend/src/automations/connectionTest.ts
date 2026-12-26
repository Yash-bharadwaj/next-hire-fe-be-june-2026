import { randomUUID } from "node:crypto";
import type { AutomationConnection } from "../models";
import { AIParsingError, askForJson } from "../services/aiParsingService";
import { findAccount, isSignedIn, withCalendar } from "../services/calendar/accounts";
import { askWhenBusy } from "../services/calendar/google";
import { deliverEmail } from "../utils/email";
import { AS_TYPED, prepareCall, sendCall, shownAddress } from "./calls";
import { noteResult, noteTest } from "./connectionHealth";
import { withoutPrivate } from "./context";
import { GOOGLE_CALENDAR } from "./integrations";
import { findTeamMember } from "./people";
import { explain } from "./problems";
import { sampleEvent } from "./sample";
import { decrypt, signatureHeaders } from "./secrets";
import { MAX_RECORDS_ANSWER, sendWebhook, type SendResult } from "./sendWebhook";
import { signInAt, withQuery } from "./signIn";
import type { Operation, ProblemCode, RunProblem, StepAttempt } from "./types";

/** What goes along with every message about an event, besides the pass. */
export const headersFor = (connection: AutomationConnection, id: string, body: string, isTest: boolean) => ({
  ...signatureHeaders(decrypt(connection.signing_secret), id, body),
  // Also with a mapping, when nothing in the body can say so.
  ...(isTest && { "webhook-test": "true" }),
});

/** The address of a webhook with all that lets it in. */
export const webhookPass = async (connection: AutomationConnection) => {
  const pass = await signInAt(connection);
  return "problem" in pass ? pass : { url: withQuery(connection.url, pass.query), headers: pass.headers };
};

/** What a test finds out, in this order, and which problems mean that it stopped there. */
const CHECKS: { key: string; label: string; stops: ProblemCode[] }[] = [
  {
    key: "reached",
    label: "System reached",
    stops: ["unsafe_address", "unknown_address", "unreachable", "timeout", "bad_certificate", "ai_off", "email_off"],
  },
  {
    key: "accepted",
    label: "Address and sign-in accepted",
    stops: ["moved", "sign_in_failed", "refused_key", "not_allowed", "not_found", "gone", "email_unverified"],
  },
  { key: "delivered", label: "Message delivered", stops: [] },
];

/** A test in steps, so that the person sees how far it got. */
export const describeTest = ({ problem, ...attempt }: StepAttempt) => {
  const stop = problem && CHECKS.findIndex(({ key, stops }) => key === "delivered" || stops.includes(problem.code));
  return {
    ...attempt,
    problem: explain(problem) ?? null,
    checks: CHECKS.map(({ key, label }, index) => ({
      key,
      label,
      state: stop === undefined || index < stop ? "passed" : index === stop ? "failed" : "not_tried",
    })),
  };
};

/** The paths in an answer that later actions can use: "data.id", or "items.0.id" in the first of a list. */
export const pathsIn = (answer: string): string[] => {
  const paths: string[] = [];
  const walk = (value: unknown, path: string, depth: number) => {
    if (depth > 8 || paths.length >= 200) return;
    if (typeof value === "object" && value !== null) {
      const entries = Array.isArray(value)
        ? value.slice(0, 1).map((one, index) => [index, one])
        : Object.entries(value);
      entries.forEach(([name, inside]) => walk(inside, path ? `${path}.${name}` : String(name), depth + 1));
    } else if (path && path.length <= 200) {
      paths.push(path);
    }
  };
  try {
    walk(JSON.parse(answer), "", 0);
  } catch {
    // An answer in words has no parts.
  }
  return paths;
};

/** Remembers how a test went, and tells it in steps. */
const conclude = async (connection: AutomationConnection, { attempt }: SendResult) => {
  await noteTest(connection, attempt);
  // One that is paused stays so until its owner turns it on, because messages may wait for it.
  if (!attempt.problem && !connection.paused_at) await noteResult(connection);
  return describeTest(attempt);
};

const notTried = (problem: RunProblem): SendResult => ({ attempt: { at: new Date().toISOString(), ms: 0, problem } });

/**
 * Sends a real message, marked as not live, and remembers how it went. With an
 * event it holds the person's newest record, as the event would send it. That
 * lets the receiver learn the details.
 */
export const testConnection = async (connection: AutomationConnection, eventType?: string) => {
  const sample = eventType ? await sampleEvent(connection.created_by, eventType) : undefined;
  const body = JSON.stringify({
    type: eventType ?? "connection.check",
    timestamp: new Date().toISOString(),
    live: false,
    data: sample
      ? withoutPrivate(sample.module, sample.context)
      : { message: `The Next Hire is connected to "${connection.name}".` },
  });
  const pass = await webhookPass(connection);
  const result =
    "problem" in pass
      ? notTried(pass.problem)
      : await sendWebhook(pass.url, body, {
          ...headersFor(connection, randomUUID(), body, true),
          ...pass.headers,
        });
  return { ...(await conclude(connection, result)), sent: body };
};

/**
 * Really does something in a connected system, with values that the person
 * typed. For their own integration it also learns what the answer looks like.
 */
export const testOperation = async (
  connection: AutomationConnection,
  operation: Operation,
  values: Record<string, string>,
) => {
  const call = prepareCall(connection, operation, values, AS_TYPED);
  if ("problem" in call) return { ...describeTest(notTried(call.problem).attempt), whole: "" };
  const { method, url, body } = call;
  const { fullAnswer = "", ...result } = await sendCall(connection, call, {
    id: randomUUID(),
    needsAnswer: true,
    longest: MAX_RECORDS_ANSWER,
  });
  const learned = result.attempt.problem ? [] : pathsIn(fullAnswer);
  if (learned.length && connection.operations) {
    const operations = connection.operations.map((one) =>
      one.key === operation.key ? { ...one, answer: learned } : one,
    );
    await connection.update({ operations });
  }
  return {
    ...(await conclude(connection, result)),
    sent: `${method} ${shownAddress(connection, url)}${body ? `\n\n${body}` : ""}`,
    learned,
    whole: fullAnswer,
  };
};

const timed = async (work: () => Promise<Partial<StepAttempt>>): Promise<StepAttempt> => {
  const start = Date.now();
  const result = await work();
  return { at: new Date(start).toISOString(), ms: Date.now() - start, ...result };
};

const EMAIL_PROBLEMS = { failed: "email_failed", unverified: "email_unverified" } as const;

/** The services of the app itself and the calendar of the person, by the key of their integration. */
const SERVICE_TESTS: Record<string, (userId: string) => Promise<Partial<StepAttempt>>> = {
  gemini: async () => {
    try {
      const answer = await askForJson('Answer with {"ready": true}.', { maxOutputTokens: 200 });
      return { answer: JSON.stringify(answer) };
    } catch (error) {
      if (!(error instanceof AIParsingError)) throw error;
      return { problem: { code: "ai_failed" } };
    }
  },
  [GOOGLE_CALENDAR]: async (userId) => {
    const account = await findAccount(userId);
    if (!isSignedIn(account)) return { problem: { code: "calendar_signed_out" } };
    const now = new Date();
    const { problem, value } = await withCalendar(account, (token) =>
      askWhenBusy(token, now, new Date(now.getTime() + 86_400_000)),
    );
    return problem ? { problem } : { answer: JSON.stringify({ busy: value }) };
  },
  email: async (userId) => {
    const me = await findTeamMember(userId);
    if (!me) return { problem: { code: "no_person" } };
    const text = "Email is set up. Messages from The Next Hire will arrive in this inbox.";
    const problem = await deliverEmail({
      to: me.email,
      subject: "Email is set up",
      text,
      html: `<p>${text}</p>`,
    });
    return problem ? { problem: { code: EMAIL_PROBLEMS[problem] } } : { answer: `Sent to ${me.email}` };
  },
};

export const testService = async (key: string, userId: string, isSetUp: boolean) =>
  describeTest(
    await timed(async () =>
      isSetUp ? SERVICE_TESTS[key](userId) : { problem: { code: key === "email" ? "email_off" : "ai_off" } },
    ),
  );
