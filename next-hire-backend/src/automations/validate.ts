import { createError } from "../middleware/errorHandler";
import { isUuid } from "../utils/uuid";
import { AutomationConnection, AutomationEventType } from "../models";
import { canEmailCandidate } from "./actions";
import { findEvent, findField, isModule, modulesOf, ownFields, type ModuleKey, type TimedEvent } from "./catalogue";
import { findTeamMember } from "./people";
import { urlProblem } from "./sendWebhook";
import { fieldsIn, isTimeZone } from "./texts";
import { OPERATORS, type Action, type Condition, type Operator, type Person, type Timing } from "./types";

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

const readWebhook = async (module: ModuleKey, value: Record<string, unknown>, owner: string): Promise<Action> => {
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

const readPerson = async (module: ModuleKey, value: unknown): Promise<Person> => {
  if (value === "me") return value;
  if (value === "recruiter") {
    return modulesOf(module).includes("job") ? value : refuse("This event has no job, so it has no recruiter");
  }
  if (!isUuid(value) || !(await findTeamMember(value))) return refuse("Choose who this is for");
  return value;
};

/** A text of an action. The fields it mentions have to come with the event. */
const readText = (module: ModuleKey, value: unknown, name: string, longest: number): string => {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) refuse(`${name} is empty`);
  if (text.length > longest) refuse(`${name} can have up to ${longest} characters`);
  const unknown = fieldsIn(text).find((path) => !findField(module, path));
  if (unknown) refuse(`This event has no field "${unknown}"`);
  return text;
};

const PRIORITIES = ["low", "medium", "high"] as const;
const MAX_DAYS = 365;

const readKind = async (module: ModuleKey, value: Record<string, unknown>, owner: string): Promise<Action> => {
  switch (value.kind) {
    case "webhook":
      return readWebhook(module, value, owner);
    case "task": {
      const days = value.due_in_days;
      const isWhole = typeof days === "number" && Number.isInteger(days) && days >= 0 && days <= MAX_DAYS;
      if (days !== undefined && days !== null && !isWhole) refuse(`A task can be due in 0 to ${MAX_DAYS} days`);
      return {
        kind: "task",
        to: await readPerson(module, value.to),
        title: readText(module, value.title, "The task", 200),
        ...(value.text ? { text: readText(module, value.text, "The description", 2000) } : {}),
        priority: PRIORITIES.find((priority) => priority === value.priority) ?? "medium",
        ...(isWhole && { due_in_days: days }),
      };
    }
    case "notice":
      return {
        kind: "notice",
        to: await readPerson(module, value.to),
        title: readText(module, value.title, "The message", 300),
      };
    case "email": {
      const isToCandidate = value.to === "candidate";
      if (isToCandidate && !canEmailCandidate(module)) refuse("This event can't send an email to a candidate");
      return {
        kind: "email",
        to: isToCandidate ? "candidate" : await readPerson(module, value.to),
        title: readText(module, value.title, "The subject", 200),
        text: readText(module, value.text, "The email", 5000),
      };
    }
    default:
      return refuse("Choose what the automation has to do");
  }
};

const TIMES = ["minutes", "hours", "days"] as const;
const LONGEST: Record<Timing["unit"], number> = { minutes: 1440, hours: 720, days: MAX_DAYS };

const readAmount = (value: unknown, unit: Timing["unit"], least: number): number => {
  const amount = typeof value === "number" ? value : NaN;
  if (!Number.isInteger(amount) || amount < least || amount > LONGEST[unit]) {
    refuse(`Enter a whole number from ${least} to ${LONGEST[unit]} ${unit}`);
  }
  return amount;
};

const readAction = async (module: ModuleKey, value: unknown, owner: string): Promise<Action> => {
  if (!isObject(value)) return refuse("Choose what the automation has to do");
  const action = await readKind(module, value, owner);
  if (!isObject(value.wait)) return action;
  const { amount, unit } = value.wait;
  const known = TIMES.find((one) => one === unit) ?? refuse("Choose minutes, hours or days");
  return { ...action, wait: { amount: readAmount(amount, known, 1), unit: known } };
};

const readTiming = ({ kind, units }: TimedEvent, value: unknown): Timing => {
  if (!isObject(value)) return refuse("Choose when it has to happen");
  const unit = units.find((known) => known === value.unit) ?? refuse("Choose minutes, hours or days");
  const direction = kind === "date" && value.direction === "before" ? "before" : "after";
  // "0 days after" is the day itself, which only a date has.
  const least = kind === "date" && direction === "after" ? 0 : 1;
  return { amount: readAmount(value.amount, unit, least), unit, direction };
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
  const field = ownFields(module).find(({ name }) => name === body.field) ?? refuse("Choose the field that changes");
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
    timing: event.time ? readTiming(event.time, body.timing) : null,
    time_zone: isTimeZone(body.time_zone) ? body.time_zone : null,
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
