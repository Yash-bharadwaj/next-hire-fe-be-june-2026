import { createError } from "../middleware/errorHandler";
import { AutomationConnection } from "../models";
import { inputsOf, nameOfField, operationsOf } from "./calls";
import { findIntegration, integrationOf, isAddressOf, OWN, takesEvents, type Integration } from "./integrations";
import { CHANGES } from "./mappings/changes";
import { encrypt } from "./secrets";
import { urlProblem } from "./sendWebhook";
import { isMappingName } from "./templates";
import { METHODS, type Operation, type OperationField, type SignIn } from "./types";

/** Checks what someone sends as a connection, and gives back only what belongs in one. */

const refuse = (message: string): never => {
  throw createError(message, 400);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readText = (value: unknown, name: string, longest: number, isNeeded = true): string => {
  const text = typeof value === "string" ? value.trim() : "";
  if (isNeeded && !text) refuse(`${name} is missing`);
  if (text.length > longest) refuse(`${name} can have up to ${longest} characters`);
  return text;
};

const readUrl = (value: unknown): string => {
  const url = String(value ?? "").trim();
  const wrong = url.length > 2000 ? "The address is too long" : urlProblem(url);
  return wrong ? refuse(wrong) : url;
};

/** Headers that decide how a message travels, or that we set ourselves. */
const OWN_HEADERS =
  /^(host|connection|content-.*|transfer-encoding|upgrade|expect|te|trailer|keep-alive|proxy-.*|webhook-.*|user-agent)$/i;

const readHeaderName = (value: unknown): string => {
  const name = readText(value, "The name of the header", 120);
  return /^[A-Za-z0-9_-]+$/.test(name) && !OWN_HEADERS.test(name) ? name : refuse(`The header "${name}" can't be used`);
};

const readSignIn = (value: unknown): SignIn => {
  const given = isObject(value) ? value : {};
  switch (given.type) {
    case "none":
    case "bearer":
      return { type: given.type };
    case "header":
      return { type: "header", name: readHeaderName(given.name) };
    case "query":
      return { type: "query", name: readText(given.name, "The name of the key in the address", 120) };
    case "basic": {
      const username = readText(given.username, "The user name", 300);
      return username.includes(":") ? refuse("The user name can't have a colon") : { type: "basic", username };
    }
    case "client": {
      const scope = readText(given.scope, "The scope", 1000, false);
      return {
        type: "client",
        token_url: readUrl(given.token_url),
        client_id: readText(given.client_id, "The client ID", 500),
        ...(scope && { scope }),
      };
    }
    default:
      return refuse("Choose how to sign in");
  }
};

const readSecret = (value: unknown): string => {
  const secret = String(value ?? "").trim();
  if (secret.length > 4000 || /[^\x20-\x7e]/.test(secret))
    refuse("The key can only have plain letters, digits and signs");
  return secret;
};

const MAX_OPERATIONS = 30;
const MAX_FIELDS = 100;
const LONGEST_VALUE = 5000;
const FIELD_TYPES = ["text", "number", "yes_no", "date", "list"] as const;
const PLACES = ["path", "query", "header", "body"] as const;

const isBodyName = (name: string) =>
  name.length <= 200 && isMappingName(name.replace(/\.\d+(?=\.|$)/g, "")) && !/(^|\.)\d{3,}(\.|$)/.test(name);

const readField = (value: unknown, isForm: boolean): OperationField => {
  if (!isObject(value)) return refuse("A field is not valid");
  const place = PLACES.find((known) => known === value.in) ?? refuse("Choose where the field goes");
  const name = place === "header" ? readHeaderName(value.name) : readText(value.name, "The name of a field", 200);
  if (name.split(".").includes("__proto__")) refuse(`"${name}" can't be a field name`);
  if (place === "body" && !isForm && !isBodyName(name)) {
    refuse(`"${name}" can't be a field name. Use letters, digits, - and _, with a dot for a field inside another`);
  }
  if (place !== "header" && /[{}]/.test(name)) refuse(`"${name}" can't be a field name`);
  const key = `${place}.${name}`;
  if (value.value !== undefined) {
    if (JSON.stringify(value.value).length > LONGEST_VALUE) refuse(`The value of "${name}" is too long`);
    if (place === "header" && /[^\x20-\x7e]/.test(String(value.value))) refuse(`The value of "${name}" is not valid`);
    return { key, in: place, name, value: value.value };
  }
  // A detail of a record could break a header, so those are always the same.
  if (place === "header") return refuse(`Enter the value of the header "${name}"`);
  const [label, hint] = [readText(value.label, "The label", 80, false), readText(value.hint, "The hint", 200, false)];
  const change = CHANGES.find(({ key: known }) => known === value.change)?.key;
  return {
    key,
    in: place,
    name,
    label: label || name,
    type: FIELD_TYPES.find((known) => known === value.type) ?? "text",
    ...((value.required === true || place === "path") && { required: true as const }),
    ...(hint && { hint }),
    ...(value.long === true && { long: true as const }),
    ...(change && { change }),
  };
};

const readPath = (value: unknown, name: string): string => {
  const path = readText(value, "The path", 500, false);
  if (!path) return "";
  if (!path.startsWith("/")) refuse(`The path of "${name}" has to start with /`);
  if (/[?#\s\\]/.test(path) || path.split("/").some((part) => /^\.{1,2}$/.test(part))) {
    refuse(`The path of "${name}" is not valid`);
  }
  return path;
};

const readOperation = (value: unknown): Operation => {
  if (!isObject(value)) return refuse("An action is not valid");
  const name = readText(value.name, "The name of an action", 80);
  const key = String(value.key);
  if (!/^[a-z0-9_-]{1,60}$/.test(key)) refuse(`The key of "${name}" is not valid`);
  const method = METHODS.find((known) => known === value.method) ?? refuse(`Choose what "${name}" does`);
  const path = readPath(value.path, name);
  const isForm = value.format === "form";
  const { fields = [], answer } = value;
  if (!Array.isArray(fields) || fields.length > MAX_FIELDS) {
    return refuse(`"${name}" can have up to ${MAX_FIELDS} fields`);
  }
  const read = fields.map((field) => readField(field, isForm));
  const twice = read.find((field, index) => read.findIndex((one) => one.key === field.key) !== index);
  if (twice) refuse(`"${twice.name}" is there twice in "${name}"`);
  const body = read.filter((field) => field.in === "body").map((field) => field.name);
  if (method === "GET" && body.length) refuse(`"${name}" only reads, so it can't send a body`);
  // "employee" can't be a text and hold "employee.name" at the same time.
  const clash = isForm ? undefined : body.find((one) => body.some((other) => other.startsWith(`${one}.`)));
  if (clash) refuse(`"${clash}" can't be a value and hold others at the same time`);
  const inPath = [...path.matchAll(/\{([^{}]+)\}/g)].map(([, place]) => place);
  const known = read.filter((field) => field.in === "path").map((field) => field.name);
  const missing = inPath.find((place) => !known.includes(place)) ?? known.find((place) => !inPath.includes(place));
  if (missing) refuse(`"{${missing}}" has to be in the path of "${name}", and among its fields`);
  const learned = Array.isArray(answer) ? answer.filter((one) => typeof one === "string" && one.length <= 200) : [];
  return {
    key,
    name,
    method,
    path,
    ...(isForm && { format: "form" as const }),
    fields: read,
    ...(learned.length && { answer: learned.slice(0, 200) as string[] }),
  };
};

const readOperations = (value: unknown): Operation[] => {
  if (!Array.isArray(value) || value.length > MAX_OPERATIONS) {
    return refuse(`An integration can have up to ${MAX_OPERATIONS} actions`);
  }
  const operations = value.map(readOperation);
  const keys = operations.map(({ key }) => key);
  if (new Set(keys).size !== keys.length) refuse("Two actions have the same key");
  return operations;
};

/** Which integration it is, with a new address or a new choice. */
const readKind = (given: unknown, url: string, before?: AutomationConnection): Integration => {
  const wanted = given ?? before?.integration;
  const known = findIntegration(wanted);
  if (known?.address && isAddressOf(known, url)) return known;
  if (given !== undefined || (known && !takesEvents(known.key))) {
    return refuse(
      known?.address
        ? `This is not an address of ${known.name}. It looks like ${known.address.placeholder}`
        : "Choose what to connect",
    );
  }
  const found = findIntegration(integrationOf(url))!;
  if (takesEvents(found.key)) return found;
  return refuse(`This is an address of ${found.name}. Connect it in Settings under Integrations`);
};

const originsOf = ({ url, sign_in: signIn }: { url: string; sign_in?: SignIn | null }) =>
  [url, ...(signIn?.type === "client" ? [signIn.token_url] : [])].map((one) => new URL(one).origin).join(" ");

/** The values of a connection. What isn't sent stays as it is. */
export const readConnection = (body: Record<string, unknown>, before?: AutomationConnection) => {
  const name = body.name === undefined && before ? before.name : readText(body.name, "The name", 120);
  const fixed = findIntegration(body.integration)?.address?.fixed;
  const url = body.url === undefined && before ? before.url : readUrl(fixed ?? body.url);
  const integration = readKind(body.integration, url, before);

  const signIn = body.sign_in === undefined ? (before?.sign_in ?? { type: "none" as const }) : readSignIn(body.sign_in);
  const wanted = integration.sign_in?.type;
  if (wanted && signIn.type !== wanted) refuse(`${integration.name} needs another way to sign in`);
  const isOpen = signIn.type === "none";
  const given = isOpen ? "" : readSecret(body.secret);
  const isSame = !!before?.secret && before.sign_in?.type === signIn.type;
  if (!isOpen && !given && !isSame) refuse("Enter the key or password too");
  // The stored key was meant for the old receiver. Whoever changes the address has to know it.
  if (!isOpen && !given && originsOf({ url, sign_in: signIn }) !== originsOf(before!)) {
    refuse("Enter the key again, because the address is of another system");
  }
  const operations =
    integration.key !== OWN
      ? null
      : body.operations === undefined
        ? (before?.operations ?? [])
        : readOperations(body.operations);
  return {
    name,
    url,
    integration: integration.key,
    sign_in: signIn,
    secret: isOpen ? null : given ? encrypt(given) : before!.secret,
    operations,
  };
};

/** A value that somebody typed. Never cut off in silence. */
export const typedText = (text: string, name: string) => readText(text, `"${name}"`, LONGEST_VALUE);

/** The values for a test or an automation: only of fields that the operation has. */
export const readValues = (
  operation: Operation,
  value: unknown,
  readOne: (text: string, name: string) => string,
): Record<string, string> => {
  const given = isObject(value) ? value : {};
  return Object.fromEntries(
    inputsOf(operation).flatMap((field) => {
      const text = String(given[field.key] ?? "").trim();
      if (!text) return field.required ? refuse(`"${nameOfField(field)}" is empty`) : [];
      return [[field.key, readOne(text, nameOfField(field))]];
    }),
  );
};

/** What the app has to know about a connection, without its secrets. */
export const describeConnection = (connection: AutomationConnection) => ({
  ...connection.toJSON(),
  /** Whether messages about events can be sent to it as they are. */
  takes_events: takesEvents(connection.integration),
  operations: operationsOf(connection),
});
