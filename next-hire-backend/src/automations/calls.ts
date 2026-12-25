import type { AutomationConnection } from "../models";
import { applyRules } from "./mappings/changes";
import { findIntegration } from "./integrations";
import { sendRequest, type SendResult } from "./sendWebhook";
import { forgetPass, signInAt, withQuery } from "./signIn";
import type { Filler } from "./texts";
import type { FilledPlace, Operation, OperationField, RunProblem } from "./types";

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

/** The ones that an automation fills in. */
export const inputsOf = ({ fields }: Operation) => fields.filter(({ value }) => value === undefined);

export const nameOfField = ({ label, name }: OperationField) => label || name;

/** For texts that were typed for a test, without details of a record in them. */
export const AS_TYPED: Pick<Filler, "fill" | "valueOf"> = { fill: (text) => text.trim(), valueOf: () => undefined };

class ValueProblem extends Error {}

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

/** Puts a value where its name says: "lines.0.text" is the text of the first of the lines. */
const putIn = (body: Record<string, unknown>, name: string, value: unknown) => {
  const path = name.split(".");
  const last = path.pop()!;
  let inside: Record<string, unknown> = body;
  path.forEach((part, index) => {
    const next = path[index + 1] ?? last;
    inside = (inside[part] ??= /^\d+$/.test(next) ? [] : {}) as Record<string, unknown>;
  });
  inside[last] = value;
};

export interface Call {
  method: Operation["method"];
  url: string;
  body: string;
  headers: Record<string, string>;
  places: FilledPlace[];
}

const asForm = (body: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(body).flatMap(([name, value]) =>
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
  const { method, path, fields, format } = operation;
  const [body, headers]: [Record<string, unknown>, Record<string, string>] = [{}, {}];
  const query: [string, string][] = [];
  const inPath = new Map<string, string>();
  const places: FilledPlace[] = [];
  try {
    for (const field of fields) {
      const isInput = field.value === undefined;
      const value = isInput ? readValue(field, values[field.key] ?? "", filler) : field.value;
      if (isInput) places.push({ name: nameOfField(field), value: value === null ? null : String(value) });
      if (value === null && isInput) {
        if (field.required || field.in === "path") throw new ValueProblem(nameOfField(field));
        continue;
      }
      if (field.in === "body") putIn(body, field.name, value);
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
  const url = new URL(connection.url);
  if (path) {
    const filled = path.replace(/\{([^{}]+)\}/g, (_whole, name: string) => inPath.get(name) ?? "");
    url.pathname = url.pathname.replace(/\/$/, "") + filled;
  }
  query.forEach(([name, value]) => url.searchParams.append(name, value));

  const hasBody = method !== "GET" && fields.some((field) => field.in === "body");
  const isForm = format === "form";
  return {
    method,
    url: url.toString(),
    body: hasBody ? (isForm ? asForm(body) : JSON.stringify(body)) : "",
    headers: {
      accept: "application/json",
      ...headers,
      ...(hasBody && { "content-type": isForm ? "application/x-www-form-urlencoded" : "application/json" }),
    },
    places,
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
  { method, url, body, headers }: Omit<Call, "places">,
  { id, needsAnswer = false }: { id: string; needsAnswer?: boolean },
): Promise<SendResult & { cause?: RunProblem }> => {
  const send = async (): Promise<SendResult> => {
    const pass = await signInAt(connection);
    if ("problem" in pass) return { attempt: { at: new Date().toISOString(), ms: 0, problem: pass.problem } };
    return sendRequest(
      withQuery(url, pass.query),
      {
        method,
        body: body || undefined,
        headers: { ...headers, ...(!REPEATABLE.includes(method) && { "idempotency-key": id }), ...pass.headers },
      },
      { needsAnswer },
    );
  };
  let result = await send();
  // Refused, so nothing was done. The pass may have ended before its time.
  if (result.attempt.status === 401 && forgetPass(connection)) result = await send();

  const { attempt } = result;
  const cause = attempt.problem;
  if (!cause) return result;
  const isUnsure = !REPEATABLE.includes(method) && mayHaveArrived(attempt);
  const code = isUnsure ? "maybe_arrived" : attempt.status === 403 ? "not_allowed" : cause.code;
  return { ...result, cause, attempt: { ...attempt, problem: { ...cause, code } } };
};
