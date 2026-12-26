import type { AutomationConnection } from "../models";
import { putAt } from "../utils/putAt";
import { wordsIn } from "./answerWords";
import { applyRules } from "./mappings/changes";
import { findIntegration, OWN } from "./integrations";
import { sendRequest, sendWebhook, type SendResult } from "./sendWebhook";
import { forgetPass, signInAt, withQuery } from "./signIn";
import type { Filler } from "./texts";
import { TEXT_STYLES } from "./textStyles";
import type { FilledPlace, Operation, OperationField, RunProblem, ShownAddress, StepAttempt } from "./types";

/*
 * Calls to connected systems. What a system can do is described as data, by us
 * for the ready-made ones and by people for their own, and this is the only
 * code that turns such a description into a request.
 */

/** What can be done through a connection. */
export const operationsOf = ({ operations, integration }: Pick<AutomationConnection, "operations" | "integration">) =>
  operations ?? findIntegration(integration)?.operations ?? [];

export const findOperation = (connection: AutomationConnection, key: unknown) =>
  operationsOf(connection).find((one) => one.key === key);

/** Whether knowing the address is enough to send there. It is, unless we know better. */
const isSecretAddress = (integration: string) => integration !== OWN && !findIntegration(integration)?.address?.fixed;

/**
 * An address as people may see it, and as it is kept with what was sent. The
 * real one only leaves the connection to make the request.
 */
export const shownAddress = (
  { integration, url: base }: Pick<AutomationConnection, "integration" | "url">,
  address = base,
): ShownAddress => {
  const url = new URL(address);
  if (isSecretAddress(integration)) return `${url.origin}/…` as ShownAddress;
  // People may have put a key in there themselves.
  new URL(base).searchParams.forEach((_value, name) => url.searchParams.set(name, "…"));
  return decodeURI(url.toString()) as ShownAddress;
};

/** What a refusal means in this very system, or usually. */
const readRefusal = (
  { integration, sign_in: signIn }: AutomationConnection,
  { status, answer = "", problem }: StepAttempt,
): RunProblem | undefined => {
  if (!problem || !status) return undefined;
  const { detail } = problem;
  const known = findIntegration(integration)?.refusals?.find(
    (one) => one.status === status && (one.says?.test(answer) ?? true),
  );
  if (known) return { code: known.code, advice: known.advice, detail };
  // Whoever signed in is known there. Without that, the address itself was refused.
  if (status === 403) return signIn && signIn.type !== "none" ? { code: "not_allowed", detail } : undefined;
  const words = problem.code === "rejected" && wordsIn(answer);
  return words ? { code: "rejected", advice: `It says: "${words}"`, detail } : undefined;
};

/** The same result, with the refusal in the words of this system. */
const explained = (connection: AutomationConnection, result: SendResult): SendResult => {
  const problem = readRefusal(connection, result.attempt);
  return problem ? { ...result, attempt: { ...result.attempt, problem } } : result;
};

/** The ones that an automation fills in. */
export const inputsOf = ({ fields }: Operation) => fields.filter(({ value }) => value === undefined);

export const nameOfField = ({ label, name }: OperationField) => label || name;

/** For texts that were typed for a test, without details of a record in them. */
export const AS_TYPED: Pick<Filler, "fill" | "valueOf"> = { fill: (text) => text.trim(), valueOf: () => undefined };

class ValueProblem extends Error {}

/** What people wrote, in the style that the system reads. */
const inStyle = (field: OperationField, text: string) => {
  if (!field.writes) return text;
  const { write, longest } = TEXT_STYLES[field.writes];
  const written = write(text);
  if (written.length <= longest) return written;
  const [is, most] = [written.length, longest].map((count) => count.toLocaleString("en-US"));
  throw new ValueProblem(`${nameOfField(field)} has ${is} characters, and up to ${most} are possible`);
};

/** A text as the kind of value that the system expects, or null when there is nothing to send. */
const readValue = (field: OperationField, text: string, { fill, valueOf }: Pick<Filler, "fill" | "valueOf">) => {
  const words = fill(text);
  const exact = valueOf(text) ?? undefined;
  if (!words && (exact === undefined || exact === "")) return null;
  switch (field.type) {
    case "number": {
      const number = Number(exact ?? words.replace(/[,\s]/g, ""));
      if (!Number.isFinite(number)) throw new ValueProblem(`${nameOfField(field)}: "${words}" is not a number`);
      return number;
    }
    case "yes_no":
      return typeof exact === "boolean" ? exact : /^(yes|true|1)$/i.test(words);
    case "date":
      return exact === undefined ? words : String(exact);
    case "list": {
      const entries = Array.isArray(exact) ? exact.map(String) : words.split(",");
      const all = entries.map((entry) => entry.trim()).filter(Boolean);
      return all.length ? all : null;
    }
    default:
      return field.change ? applyRules(words, { change: field.change }) : words;
  }
};

export interface Call {
  method: Operation["method"];
  url: string;
  body: string;
  headers: Record<string, string>;
  places: FilledPlace[];
  /** For when the system has the record already. */
  if_there?: Pick<Call, "method" | "url">;
}

/** An address of the system: its base, and a path in which the names in braces are filled in. */
const addressOf = (base: string, path: string, valueOf: (name: string) => string | undefined) => {
  const url = new URL(base);
  if (path) {
    const filled = path.replace(/\{([^{}]+)\}/g, (_whole, name: string) => valueOf(name) ?? "");
    url.pathname = url.pathname.replace(/\/$/, "") + filled;
  }
  return url;
};

/** A form has names and values only, so a name with dots in it stays as it is. */
const asForm = (fields: [string, unknown][]) =>
  new URLSearchParams(
    fields.flatMap(([name, value]) =>
      (Array.isArray(value) ? value : [value]).map((one): [string, string] => [name, String(one)]),
    ),
  ).toString();

/** The request that an operation makes with these values, or why there can't be one. */
export const prepareCall = (
  connection: AutomationConnection,
  operation: Operation,
  values: Record<string, string>,
  filler: Pick<Filler, "fill" | "valueOf">,
): Call | { problem: RunProblem } => {
  const { method, path, fields, format, if_there: other } = operation;
  const isForm = format === "form";
  const [body, headers]: [Record<string, unknown>, Record<string, string>] = [{}, {}];
  const form: [string, unknown][] = [];
  const query: [string, string][] = [];
  const inPath = new Map<string, string>();
  const byKey = new Map<string, string>();
  const places: FilledPlace[] = [];
  try {
    for (const field of fields) {
      const isInput = field.value === undefined;
      const value = isInput ? readValue(field, values[field.key] ?? "", filler) : field.value;
      // Before it gets the style of the system: people check the words themselves.
      if (isInput) places.push({ name: nameOfField(field), value: value === null ? null : String(value) });
      if (value === null && isInput) {
        if (field.required || field.in === "path") throw new ValueProblem(nameOfField(field));
        continue;
      }
      const sent = isInput && typeof value === "string" ? inStyle(field, value) : value;
      if (field.in === "body" && isForm) form.push([field.name, sent]);
      if (field.in === "body" && !isForm && !putAt(body, field.name, sent)) {
        throw new ValueProblem(`"${field.name}" doesn't fit with the other names`);
      }
      byKey.set(field.key, encodeURIComponent(String(value)));
      if (field.in === "header") headers[field.name] = String(value);
      if (field.in === "query") query.push([field.name, String(value)]);
      if (field.in === "path") {
        // They would lead to another part of the system.
        if (/^\.{1,2}$/.test(String(value))) throw new ValueProblem(`${nameOfField(field)}: "${value}"`);
        inPath.set(field.name, encodeURIComponent(String(value)));
      }
    }
  } catch (error) {
    if (!(error instanceof ValueProblem)) throw error;
    return { problem: { code: "value_missing", detail: error.message } };
  }
  const url = addressOf(connection.url, path, (name) => inPath.get(name));
  query.forEach(([name, value]) => url.searchParams.append(name, value));

  const hasBody = method !== "GET" && fields.some((field) => field.in === "body");
  return {
    method,
    url: url.toString(),
    body: hasBody ? (isForm ? asForm(form) : JSON.stringify(body)) : "",
    headers: {
      accept: "application/json",
      ...headers,
      ...(hasBody && { "content-type": isForm ? "application/x-www-form-urlencoded" : "application/json" }),
    },
    places,
    ...(other && {
      if_there: {
        method: other.method,
        url: withQuery(addressOf(connection.url, other.path, (name) => byKey.get(name)).toString(), other.query ?? {}),
      },
    }),
  };
};

/** Done twice, these leave the same behind as done once. */
const REPEATABLE: Operation["method"][] = ["GET", "PUT", "DELETE"];

/** Whether the system may have done it all the same, so that trying again could do it twice. */
const mayHaveArrived = ({ status, problem }: SendResult["attempt"]) =>
  problem?.code === "timeout" ||
  (problem?.code === "server_error" && status !== 503) ||
  (problem?.code === "unreachable" && /reset|hang up|EPIPE/i.test(problem.detail ?? ""));

/**
 * Makes a call. `id` stays the same when the same call is tried again, for
 * systems that recognise it. `cause` is what went wrong with the connection.
 */
export const sendCall = async (
  connection: AutomationConnection,
  { method, url, body, headers, if_there: other }: Omit<Call, "places">,
  { id, ...wanted }: { id: string; needsAnswer?: boolean; longest?: number },
): Promise<SendResult & { cause?: RunProblem }> => {
  const send = async (to: Pick<Call, "method" | "url"> = { method, url }): Promise<SendResult> => {
    const pass = await signInAt(connection);
    if ("problem" in pass) return { attempt: { at: new Date().toISOString(), ms: 0, problem: pass.problem } };
    return sendRequest(
      withQuery(to.url, pass.query),
      {
        method: to.method,
        body: body || undefined,
        headers: { ...headers, ...(!REPEATABLE.includes(to.method) && { "idempotency-key": id }), ...pass.headers },
      },
      wanted,
    );
  };
  let result = await send();
  // Refused, so nothing was done. The pass may have ended before its time.
  if (result.attempt.status === 401 && forgetPass(connection)) result = await send();

  // It has the record already, so nothing was done yet.
  if (other && result.attempt.status === 409) result = await send(other);
  result = explained(connection, result);
  const { attempt } = result;
  const cause = attempt.problem;
  if (!cause) return result;
  const isUnsure = !REPEATABLE.includes(method) && mayHaveArrived(attempt);
  return {
    ...result,
    cause,
    attempt: isUnsure ? { ...attempt, problem: { ...cause, code: "maybe_arrived" } } : attempt,
  };
};

/** Sends one message in JSON to a connection that takes events as they are. */
export const sendEvent = async (
  connection: AutomationConnection,
  body: string,
  headers: Record<string, string>,
  options?: { needsAnswer?: boolean },
): Promise<SendResult> => {
  const pass = await signInAt(connection);
  if ("problem" in pass) return { attempt: { at: new Date().toISOString(), ms: 0, problem: pass.problem } };
  const address = withQuery(connection.url, pass.query);
  return explained(connection, await sendWebhook(address, body, { ...headers, ...pass.headers }, options));
};
