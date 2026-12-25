import { createError } from "../middleware/errorHandler";
import { AutomationConnection, AutomationEventType } from "../models";
import { findEvent, findField, isModule, MODULES, type ModuleKey } from "./catalogue";
import { urlProblem } from "./sendWebhook";
import { OPERATORS, type Action, type Condition, type Operator } from "./types";

const MAX_CONDITIONS = 10;
const MAX_ACTIONS = 5;

const refuse = (message: string): never => {
  throw createError(message, 400);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const readName = (value: unknown): string => {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > 120) refuse("Enter a name of at most 120 characters");
  return name;
};

const readCondition = (module: ModuleKey, value: unknown): Condition => {
  if (!isObject(value)) return refuse("A condition is not valid");
  const path = String(value.field);
  const field = findField(module, path) ?? refuse(`This event has no field "${path}"`);
  const operator = value.operator as Operator;
  const known = Object.prototype.hasOwnProperty.call(OPERATORS, operator) ? OPERATORS[operator] : undefined;
  if (!(known?.types as readonly string[] | undefined)?.includes(field.type)) {
    return refuse(`${field.label} can't be compared that way`);
  }
  if (operator === "is_empty" || operator === "is_not_empty") return { field: path, operator };

  const given = value.value;
  if (given === undefined || given === null || given === "" || typeof given === "object") {
    return refuse(`Enter a value for ${field.label}`);
  }
  if (field.type === "number" && !Number.isFinite(Number(given))) refuse(`${field.label} needs a number`);
  if (field.type === "date" && Number.isNaN(Date.parse(String(given)))) refuse(`${field.label} needs a date`);
  if (field.options && !field.options.includes(String(given))) refuse(`${field.label} can't be "${given}"`);
  if (String(given).length > 500) refuse(`The value for ${field.label} is too long`);
  return { field: path, operator, value: given as string | number | boolean };
};

const readAction = async (module: ModuleKey, value: unknown, owner: string): Promise<Action> => {
  if (!isObject(value) || value.kind !== "webhook") return refuse("Choose what the automation has to do");
  const connection = await AutomationConnection.findOne({
    where: { id: String(value.connection_id), created_by: owner },
    attributes: ["id"],
  }).catch(() => null); // Postgres refuses an id that isn't one.
  if (!connection) return refuse("Choose a connection to send to");
  const include = Array.isArray(value.include) ? value.include.map(String) : [];
  const unknown = include.find((path) => !findField(module, path)?.isPrivate);
  if (unknown) refuse(`This event has no private field "${unknown}"`);
  return { kind: "webhook", connection_id: connection.id, include: [...new Set(include)] };
};

/** An event this person may use: one from the list, or one they defined. */
const findOwnEvent = async (type: string, owner: string) => {
  const event = await findEvent(type);
  if (!event || !type.startsWith("custom:")) return event;
  const isTheirs = await AutomationEventType.count({ where: { id: type.slice("custom:".length), created_by: owner } });
  return isTheirs ? event : undefined;
};

/** Checks what someone sends as an event of their own. */
export const readEventType = (body: Record<string, unknown>) => {
  const module = String(body.module);
  if (!isModule(module)) return refuse("Choose what the event is about");
  const field =
    MODULES[module].fields.find(({ name }) => name === body.field) ?? refuse("Choose the field that changes");
  if (field.type === "list") refuse(`${field.label} can't start an event`);
  const readValue = (value: unknown) => {
    const text = String(value ?? "").trim();
    if (!text) return null;
    if (text.length > 500) refuse("The value is too long");
    if (field.type === "date") refuse("An event can't wait for one date. Use a condition instead.");
    if (field.type === "number" && !Number.isFinite(Number(text))) refuse(`${field.label} needs a number`);
    if (field.options && !field.options.includes(text)) refuse(`${field.label} can't be "${text}"`);
    return field.type === "number" ? String(Number(text)) : text;
  };
  const [from_value, to_value] = [readValue(body.from_value), readValue(body.to_value)];
  if (from_value !== null && from_value === to_value) refuse("The value before and after are the same");
  return { name: readName(body.name), module, field: field.name, from_value, to_value };
};

/** Checks what someone sends as an automation, and gives back only what belongs in one. */
export const readAutomation = async (body: Record<string, unknown>, owner: string) => {
  const event =
    (await findOwnEvent(String(body.event_type), owner)) ?? refuse("Choose the event that starts the automation");
  const { conditions = [], actions } = body;
  if (!Array.isArray(conditions) || conditions.length > MAX_CONDITIONS) {
    return refuse(`An automation can have up to ${MAX_CONDITIONS} conditions`);
  }
  if (!Array.isArray(actions) || actions.length === 0 || actions.length > MAX_ACTIONS) {
    return refuse(`An automation needs 1 to ${MAX_ACTIONS} actions`);
  }
  return {
    name: readName(body.name),
    event_type: event.type,
    match: body.match === "any" ? ("any" as const) : ("all" as const),
    conditions: conditions.map((condition) => readCondition(event.module, condition)),
    actions: await Promise.all(actions.map((action) => readAction(event.module, action, owner))),
  };
};

/** Headers that decide how a message travels, or that we set ourselves. */
const OWN_HEADERS =
  /^(host|connection|content-.*|transfer-encoding|upgrade|expect|te|trailer|keep-alive|proxy-.*|webhook-.*|user-agent)$/i;

export const readUrl = (value: unknown): string => {
  const url = String(value ?? "").trim();
  const wrong = url.length > 2000 ? "The address is too long" : urlProblem(url);
  return wrong ? refuse(wrong) : url;
};

/** The optional header with a key. Left out: undefined. Emptied: null. */
export const readAuthHeader = (body: Record<string, unknown>) => {
  if (body.auth_header_name === undefined) return undefined;
  const name = String(body.auth_header_name ?? "").trim();
  if (!name) return null;
  const value = String(body.auth_header_value ?? "").trim();
  if (!/^[A-Za-z0-9-]{1,120}$/.test(name) || OWN_HEADERS.test(name)) refuse("This header name can't be used");
  if (value.length > 4000 || /[^\x20-\x7e]/.test(value))
    refuse("The key can only have plain letters, digits and signs");
  return { name, value };
};
