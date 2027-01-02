import { createError } from "../middleware/errorHandler";
import { isUuid } from "../utils/uuid";
import { AutomationConnection, AutomationEventType, AutomationPicture } from "../models";
import { TEMPLATE_KINDS, type AutomationTemplateAttributes } from "../models/Automation";
import { canEmailCandidate, keptBy } from "./actions";
import { cleanPage } from "./documents/ownPage";
import { LONGEST_ANSWER } from "../ai/features";
import { keptOf, permissionsFor, readingsFor, PAGE_SECTIONS, REPORT_PLACES, WEB_MODULES } from "./agents";
import {
  findEvent,
  findField,
  findList,
  isModule,
  modulesOf,
  ownFields,
  type ModuleField,
  type ModuleKey,
  type TimedEvent,
} from "./catalogue";
import { findChangeable, optionsOf } from "./changeable";
import { CHOICES } from "./choices";
import { findOperation } from "./calls";
import { readValues } from "./connectionInput";
import { takesEvents } from "./integrations";
import { findTeamMember } from "./people";
import { findTemplate, isMappingName } from "./templates";
import { CHANGES } from "./mappings/changes";
import { findTarget } from "./mappings/targets";
import { fieldsIn, RECORD_LINK } from "./texts";
import { isTimeZone } from "../utils/timeZone";
import {
  OPERATORS,
  type Action,
  type AgentAnswer,
  type AgentContent,
  type AgentParameters,
  type AgentTrigger,
  type Block,
  type Condition,
  type KeptDetail,
  type MappedField,
  type MappingContent,
  type Operator,
  type Paper,
  type Person,
  type TemplateContent,
  type TheirValue,
  type Theirs,
  type Timing,
} from "./types";

const MAX_CONDITIONS = 10;
const MAX_ACTIONS = 5;
const MAX_KEPT = 20;
const MAX_BLOCKS = 60;
const MAX_ROWS = 60;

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

const assertFits = ({ type, label, options }: ModuleField, given: unknown) => {
  if (type === "number" && !Number.isFinite(Number(given))) refuse(`${label} needs a number`);
  if (type === "date" && Number.isNaN(Date.parse(String(given)))) refuse(`${label} needs a date`);
  if (options && !options.includes(String(given))) refuse(`${label} can't be "${given}"`);
  if (String(given).length > 500) refuse(`The value for ${label} is too long`);
};

/** Values to try instead of those of a record, as the record would have them. Empty text is no value. */
const readOtherValues = (module: ModuleKey, value: unknown): Record<string, unknown> => {
  if (!isObject(value)) return {};
  return Object.fromEntries(
    Object.entries(value).map(([path, given]) => {
      const field = findField(module, path) ?? refuse(`This trigger has no field "${path}"`);
      if (given === null || given === "") return [path, null];
      if (typeof given === "object" && !Array.isArray(given)) refuse(`The value for ${field.label} is not valid`);
      assertFits(field, given);
      switch (field.type) {
        case "number":
          return [path, Number(given)];
        case "date":
          return [path, new Date(String(given)).toISOString()];
        case "yes_no":
          return [path, given === true || given === "true"];
        case "list": {
          const entries = Array.isArray(given) ? given : String(given).split(",");
          return [path, entries.map((entry) => String(entry).trim()).filter(Boolean)];
        }
        default:
          return [path, String(given)];
      }
    }),
  );
};

/** The record and the other values that someone wants to try an event with. */
export const readSample = async (type: string, { record_id, values }: Record<string, unknown>) => {
  const event = (await findEvent(type)) ?? refuse("Choose a trigger");
  if (record_id !== undefined && !isUuid(record_id)) refuse("Choose a record");
  return { recordId: record_id as string | undefined, values: readOtherValues(event.module, values) };
};

const readCondition = (module: ModuleKey, value: unknown): Condition => {
  if (!isObject(value)) return refuse("A condition is not valid");
  const path = String(value.field);
  const field = findField(module, path) ?? refuse(`This trigger has no field "${path}"`);
  const operator = value.operator as Operator;
  const known = Object.prototype.hasOwnProperty.call(OPERATORS, operator) ? OPERATORS[operator] : undefined;
  if (!(known?.types as readonly string[] | undefined)?.includes(field.type)) {
    return refuse(`${field.label} can't be compared that way`);
  }
  if (operator === "is_empty" || operator === "is_not_empty") return { field: path, operator };

  const { value: given } = value;
  if (given === undefined || given === null || given === "" || typeof given === "object") {
    return refuse(`Enter a value for ${field.label}`);
  }
  assertFits(field, given);
  return { field: path, operator, value: given as string | number | boolean };
};

/** What the actions of one automation are checked against. */
interface Setting {
  module: ModuleKey;
  owner: string;
  /** The details that actions before this one keep from an answer. */
  answers: Set<string>;
  /** Those of them that an AI wrote. */
  written: Set<string>;
}

const readKept = (value: unknown, answers: Set<string>): KeptDetail[] => {
  if (!Array.isArray(value)) return [];
  if (value.length > MAX_KEPT) refuse(`An action can keep up to ${MAX_KEPT} details of an answer`);
  return value.map((one) => {
    if (!isObject(one)) return refuse("A detail of the answer is not valid");
    const label = typeof one.label === "string" ? one.label.trim() : "";
    const path = typeof one.path === "string" ? one.path.trim() : "";
    const key = String(one.key);
    if (!label || label.length > 60) refuse("Give each detail of the answer a name of at most 60 characters");
    if (!path || path.length > 200) refuse(`Enter where "${label}" is in the answer`);
    if (!/^[a-z0-9_]{1,60}$/.test(key) || answers.has(key)) refuse(`Another detail is already called "${label}"`);
    answers.add(key);
    return { key, label, path };
  });
};

/** A template of this person whose details all come with the event. */
const readTemplateId = async (
  value: unknown,
  kind: AutomationTemplateAttributes["kind"],
  { module, owner }: Setting,
) => {
  const template = isUuid(value) ? await findTemplate(value, owner, kind) : null;
  if (!template) {
    return refuse(kind === "mapping" ? "Choose a mapping" : kind === "agent" ? "Choose an agent" : "Choose a template");
  }
  if (!template.is_active) refuse(`"${template.name}" is turned off. Turn it on, or choose another.`);
  if (!modulesOf(module).includes(template.module as ModuleKey)) {
    refuse(`"${template.name}" needs details that don't come with this trigger`);
  }
  return template.id;
};

/** Its answers come from the agent itself, so that later actions can only use what it really says. */
const readAgent = async (value: Record<string, unknown>, setting: Setting): Promise<Action> => {
  const agent_id = await readTemplateId(value.agent_id, "agent", setting);
  const agent = await findTemplate(agent_id, setting.owner, "agent");
  const before = (Array.isArray(value.keep) ? value.keep : []).filter(isObject) as unknown as KeptDetail[];
  const keep = keptOf(agent!.content as AgentContent, before, setting.answers);
  for (const { key } of keep) {
    setting.answers.add(key);
    setting.written.add(key);
  }
  return { kind: "agent", agent_id, keep };
};

const usesAi = (text: string, { written }: Setting) =>
  fieldsIn(text).some((path) => written.has(path.slice("answer.".length)));

/** The AI can be wrong or unkind, so a person reads what it wrote before a candidate does. */
const isWrittenByAi = (action: Action, setting: Setting) =>
  action.kind === "email" && action.to === "candidate" && usesAi(`${action.title ?? ""} ${action.text ?? ""}`, setting);

const findConnection = async (id: unknown, owner: string) =>
  isUuid(id) ? AutomationConnection.findOne({ where: { id, created_by: owner } }) : null;

const readAwaited = (value: Record<string, unknown>, { answers }: Setting) =>
  value.awaits_answer === true ? { awaits_answer: true as const, keep: readKept(value.keep, answers) } : {};

const readWebhook = async (value: Record<string, unknown>, setting: Setting): Promise<Action> => {
  const { module, owner } = setting;
  const connection = await findConnection(value.connection_id, owner);
  if (!connection) return refuse("Choose a connection to send to");
  if (!takesEvents(connection.integration)) {
    refuse(`"${connection.name}" takes no webhooks. Choose "Use an integration" for it.`);
  }
  const include = Array.isArray(value.include) ? value.include.map(String) : [];
  const unknown = include.find((path) => !findField(module, path)?.isPrivate);
  if (unknown) refuse(`This trigger has no private field "${unknown}"`);
  return {
    kind: "webhook",
    connection_id: connection.id,
    ...(value.mapping_id
      ? { mapping_id: await readTemplateId(value.mapping_id, "mapping", setting) }
      : { include: [...new Set(include)] }),
    ...readAwaited(value, setting),
  };
};

const readCall = async (value: Record<string, unknown>, setting: Setting): Promise<Action> => {
  const connection = await findConnection(value.connection_id, setting.owner);
  if (!connection) return refuse("Choose an integration");
  const operation = findOperation(connection, value.operation);
  if (!operation) return refuse(`Choose what to do in "${connection.name}"`);
  const values = readValues(operation, value.values, (text, name) => readText(setting, text, `"${name}"`, 5000));
  const isWritten = Object.values(values).some((text) => usesAi(text, setting));
  return {
    kind: "call",
    connection_id: connection.id,
    operation: operation.key,
    values,
    ...(operation.reaches_person && isWritten && { approve: true as const }),
    ...readAwaited(value, setting),
  };
};

const readPerson = async (module: ModuleKey, value: unknown): Promise<Person> => {
  if (value === "me") return value;
  if (value === "recruiter") {
    return modulesOf(module).includes("job") ? value : refuse("This trigger has no job, so it has no recruiter");
  }
  if (!isUuid(value) || !(await findTeamMember(value))) return refuse("Choose who this is for");
  return value;
};

type TextSetting = Pick<Setting, "module"> & Partial<Setting>;

/** A text of an action or template. The fields it mentions have to come with the event. */
const readText = ({ module, answers }: TextSetting, value: unknown, name: string, longest: number): string => {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) refuse(`${name} is empty`);
  if (text.length > longest) refuse(`${name} can have up to ${longest} characters`);
  const isKnown = (path: string) =>
    path === RECORD_LINK ||
    !!findField(module, path) ||
    (path.startsWith("answer.") && !!answers?.has(path.slice("answer.".length)));
  const unknown = fieldsIn(text).find((path) => !isKnown(path));
  if (unknown) refuse(`There is no detail "${unknown}" here`);
  return text;
};

const PRIORITIES = ["low", "medium", "high"] as const;
const MAX_DAYS = 365;

const readKind = async (value: Record<string, unknown>, setting: Setting): Promise<Action> => {
  const { module } = setting;
  switch (value.kind) {
    case "webhook":
      return readWebhook(value, setting);
    case "call":
      return readCall(value, setting);
    case "agent":
      return readAgent(value, setting);
    case "document":
      return { kind: "document", template_id: await readTemplateId(value.template_id, "document", setting) };
    case "task": {
      const days = value.due_in_days;
      const isWhole = typeof days === "number" && Number.isInteger(days) && days >= 0 && days <= MAX_DAYS;
      if (days !== undefined && days !== null && !isWhole) refuse(`A task can be due in 0 to ${MAX_DAYS} days`);
      return {
        kind: "task",
        to: await readPerson(module, value.to),
        title: readText(setting, value.title, "The task", 200),
        ...(value.text ? { text: readText(setting, value.text, "The description", 2000) } : {}),
        priority: PRIORITIES.find((priority) => priority === value.priority) ?? "medium",
        ...(isWhole && { due_in_days: days }),
      };
    }
    case "change": {
      const field = String(value.field);
      const changeable = findChangeable(field);
      if (!changeable || !modulesOf(module).includes(field.split(".")[0] as ModuleKey)) {
        return refuse("Choose what has to change");
      }
      const to = optionsOf(changeable).find((option) => option === value.value) ?? refuse("Choose the new value");
      return { kind: "change", field, value: to };
    }
    case "notice":
      return {
        kind: "notice",
        to: await readPerson(module, value.to),
        title: readText(setting, value.title, "The message", 300),
      };
    case "email": {
      const isToCandidate = value.to === "candidate";
      if (isToCandidate && !canEmailCandidate(module)) refuse("This trigger can't send an email to a candidate");
      return {
        kind: "email",
        to: isToCandidate ? "candidate" : await readPerson(module, value.to),
        ...(value.template_id
          ? { template_id: await readTemplateId(value.template_id, "email", setting) }
          : {
              title: readText(setting, value.title, "The subject", 200),
              text: readText(setting, value.text, "The email", 5000),
            }),
        ...(value.attachment_id
          ? { attachment_id: await readTemplateId(value.attachment_id, "document", setting) }
          : {}),
        ...(isToCandidate && value.at_night === true && { at_night: true as const }),
      };
    }
    default:
      return refuse("Choose what the event has to do");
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

const readAction = async (value: unknown, setting: Setting): Promise<Action> => {
  if (!isObject(value)) return refuse("Choose what the event has to do");
  const read = await readKind(value, setting);
  // A document only stays in the app, so there is nothing to approve.
  const needsYes = (value.approve === true && read.kind !== "document") || isWrittenByAi(read, setting);
  const action = needsYes ? { ...read, approve: true as const } : read;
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
export const findOwnEvent = async (type: string, owner: string) => {
  const event = await findEvent(type);
  if (!event || !type.startsWith("custom:")) return event;
  const isTheirs = await AutomationEventType.count({ where: { id: type.slice("custom:".length), created_by: owner } });
  return isTheirs ? event : undefined;
};

/** Checks what someone sends as an event of their own. */
export const readEventType = (body: Record<string, unknown>) => {
  const module = String(body.module);
  if (!isModule(module)) return refuse("Choose what the trigger is about");
  const field = ownFields(module).find(({ name }) => name === body.field) ?? refuse("Choose the field that changes");
  if (field.type === "list") refuse(`${field.label} can't start a trigger`);
  const readValue = (value: unknown) => {
    const text = String(value ?? "").trim();
    if (!text) return null;
    if (text.length > 500) refuse("The value is too long");
    if (field.type === "date") refuse("A trigger can't wait for one date. Use a condition instead.");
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
  const event = (await findOwnEvent(String(body.event_type), owner)) ?? refuse("Choose a trigger");
  const { conditions = [], actions } = body;
  if (!Array.isArray(conditions) || conditions.length > MAX_CONDITIONS) {
    return refuse(`An event can have up to ${MAX_CONDITIONS} conditions`);
  }
  if (!Array.isArray(actions) || actions.length === 0 || actions.length > MAX_ACTIONS) {
    return refuse(`An event needs 1 to ${MAX_ACTIONS} actions`);
  }
  // One after the other: a text can use what an action before it keeps.
  const setting: Setting = { module: event.module, owner, answers: new Set(), written: new Set() };
  const checked: Action[] = [];
  for (const action of actions) checked.push(await readAction(action, setting));
  return {
    name: readName(body.name),
    event_type: event.type,
    timing: event.time ? readTiming(event.time, body.timing) : null,
    time_zone: isTimeZone(body.time_zone) ? body.time_zone : null,
    match: body.match === "any" ? ("any" as const) : ("all" as const),
    conditions: conditions.map((condition) => readCondition(event.module, condition)),
    actions: checked,
  };
};

/** When an agent about such a record starts by itself. Null: only when somebody presses Run. */
export const readTrigger = async (module: ModuleKey, value: unknown, owner: string): Promise<AgentTrigger | null> => {
  if (value === null) return null;
  if (!isObject(value)) return refuse("Choose when the agent runs");
  const event = (await findOwnEvent(String(value.event_type), owner)) ?? refuse("Choose what starts the agent");
  if (event.action === "deleted" || !modulesOf(event.module).includes(module)) {
    return refuse("This can't start the agent, because the details that it reads don't come with it");
  }
  return {
    event_type: event.type,
    timing: event.time ? readTiming(event.time, value.timing) : null,
    tell_me: value.tell_me === true,
  };
};

/** More don't fit on a sheet of paper. */
const MAX_TABLE_COLUMNS = 8;

const readBlock = (module: ModuleKey, value: unknown): Block => {
  if (!isObject(value)) return refuse("A part of the template is not valid");
  const setting = { module };
  const label = (given: unknown, name: string) => {
    const text = typeof given === "string" ? given.trim() : "";
    if (text.length > 120) refuse(`${name} can have up to 120 characters`);
    return text;
  };
  switch (value.type) {
    case "heading":
      return { type: "heading", text: readText(setting, value.text, "A heading", 200) };
    case "text":
      return { type: "text", text: readText(setting, value.text, "A text", 5000) };
    case "details": {
      const { rows } = value;
      if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS) {
        return refuse(`A list of details needs 1 to ${MAX_ROWS} rows`);
      }
      return {
        type: "details",
        rows: rows.map((row) => {
          if (!isObject(row)) return refuse("A row is not valid");
          const name = label(row.label, "The name of a row") || refuse("Give each row a name");
          return { label: name, text: readText(setting, row.text, `"${name}"`, 1000) };
        }),
      };
    }
    case "list": {
      const list = String(value.list);
      const isKnown = findList(list)?.module === module || findField(module, list)?.type === "list";
      return isKnown ? { type: "list", list } : refuse("Choose which list to show");
    }
    case "code": {
      const name = label(value.label, "The text under a QR code");
      return { type: "code", text: readText(setting, value.text, "The QR code", 500), ...(name && { label: name }) };
    }
    case "table": {
      const { columns, rows } = value;
      if (!Array.isArray(columns) || columns.length === 0 || columns.length > MAX_TABLE_COLUMNS) {
        return refuse(`A table needs 1 to ${MAX_TABLE_COLUMNS} columns`);
      }
      if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS) {
        return refuse(`A table needs 1 to ${MAX_ROWS} rows`);
      }
      // A cell can stay empty, such as the one before a total.
      const readCell = (cell: unknown) => (cell ? readText(setting, cell, "A cell of a table", 1000) : "");
      return {
        type: "table",
        columns: columns.map((column) => label(column, "The name of a column") || refuse("Give each column a name")),
        rows: rows.map((row) => columns.map((_, index) => readCell(Array.isArray(row) ? row[index] : ""))),
      };
    }
    case "line":
      return { type: "line" };
    default:
      return refuse("Choose what to add to the template");
  }
};

const readPaper = (value: unknown): Paper => {
  const { size, direction } = isObject(value) ? value : {};
  return {
    size: size === "Letter" ? "Letter" : "A4",
    direction: direction === "landscape" ? "landscape" : "portrait",
  };
};

const readLogoId = async (value: unknown) => {
  if (!value) return {};
  const isKnown = isUuid(value) && (await AutomationPicture.count({ where: { id: value } }));
  return isKnown ? { logo: value } : refuse("The logo is not there any more. Add it again.");
};

const readContent = async (kind: "email" | "document", module: ModuleKey, value: unknown): Promise<TemplateContent> => {
  const { blocks, header, footer, paper, logo, page } = isObject(value) ? value : {};
  if (kind === "document" && typeof page === "string" && page.trim()) {
    const clean = cleanPage(page);
    const unknown = fieldsIn(clean).find((path) => path !== RECORD_LINK && !findField(module, path));
    if (unknown) refuse(`There is no detail "${unknown}" here`);
    return { blocks: [], page: clean, paper: readPaper(paper) };
  }
  if (!Array.isArray(blocks) || blocks.length === 0 || blocks.length > MAX_BLOCKS) {
    return refuse(`A template needs 1 to ${MAX_BLOCKS} parts`);
  }
  const content = { blocks: blocks.map((block) => readBlock(module, block)), ...(await readLogoId(logo)) };
  if (kind === "email") return content;
  return {
    ...content,
    ...(header ? { header: readText({ module }, header, "The top of the page", 1000) } : {}),
    ...(footer ? { footer: readText({ module }, footer, "The bottom of the page", 1000) } : {}),
    paper: readPaper(paper),
  };
};

const THEIR_TYPES = ["text", "number", "yes_no", "date", "list"] as const;
const MAX_THEIR_FIELDS = 300;

/** Their side of a mapping, as mappings/theirs.ts read it from a file. */
const readTheirSide = (value: unknown): Theirs | undefined => {
  if (!isObject(value)) return undefined;
  const { fields, list } = value;
  if (!Array.isArray(fields) || fields.length > MAX_THEIR_FIELDS)
    return refuse("The fields of the other system are not valid");
  const isShort = (text: unknown): text is string => typeof text === "string" && text.length <= 300;
  const isValue = (one: unknown) => typeof one === "number" || typeof one === "boolean" || isShort(one);
  return {
    list: isShort(list) ? list : "",
    fields: fields.map((field) => {
      const { path, type, example, required, options } = isObject(field) ? field : {};
      if (!isShort(path) || !path || /[{}]/.test(path)) return refuse("A field of the other system has no name");
      const hasExample = Array.isArray(example) ? example.length <= 10 && example.every(isValue) : isValue(example);
      return {
        path,
        type: THEIR_TYPES.find((known) => known === type) ?? "text",
        ...(hasExample && { example: example as TheirValue }),
        ...(required === true && { required: true }),
        ...(Array.isArray(options) && { options: options.filter(isShort).slice(0, 100) }),
      };
    }),
  };
};

/** What happens to a value on its way, as far as it is said. */
const readRules = (name: string, { change, values, otherwise }: Record<string, unknown>) => {
  const words = (value: unknown, longest: number) => {
    const text = String(value ?? "").trim();
    return text.length > longest ? refuse(`"${name}" has a text that is too long`) : text;
  };
  const known = change
    ? (CHANGES.find(({ key }) => key === change)?.key ?? refuse("Choose how to change it"))
    : undefined;
  if (values !== undefined && (!Array.isArray(values) || values.length > 100)) {
    refuse(`"${name}" can have up to 100 words to translate`);
  }
  const translated = ((values ?? []) as unknown[]).map((pair) => {
    const { from, to } = isObject(pair) ? pair : {};
    return { from: words(from, 300) || refuse(`Say which word to translate for "${name}"`), to: words(to, 300) };
  });
  const instead = words(otherwise, 1000);
  return {
    ...(known && { change: known }),
    ...(translated.length > 0 && { values: translated }),
    ...(instead && { otherwise: instead }),
  };
};

const readMappedFields = (value: unknown, readField: (field: Record<string, unknown>, name: string) => MappedField) => {
  const { fields } = isObject(value) ? value : {};
  if (!Array.isArray(fields) || fields.length === 0 || fields.length > MAX_ROWS) {
    return refuse(`A mapping needs 1 to ${MAX_ROWS} fields`);
  }
  return fields.map((field) =>
    isObject(field) ? readField(field, String(field.name ?? "").trim()) : refuse("A field is not valid"),
  );
};

/** Our details under the names of a receiver. */
const readMapping = (module: ModuleKey, value: unknown): MappingContent => {
  const names: string[] = [];
  const fields = readMappedFields(value, (field, name) => {
    if (!isMappingName(name)) {
      refuse(`"${name}" can't be a field name. Use letters, digits, - and _, with a dot for a field inside another`);
    }
    // "employee" can't be a text and hold "employee.name" at the same time.
    const clash = names.find((known) => `${known}.`.startsWith(`${name}.`) || `${name}.`.startsWith(`${known}.`));
    if (clash) refuse(clash === name ? `"${name}" is there twice` : `"${clash}" and "${name}" can't both be sent`);
    names.push(name);
    return { name, text: readText({ module }, field.text, `"${name}"`, 1000), ...readRules(name, field) };
  });
  const theirs = readTheirSide((value as Record<string, unknown>).theirs);
  return { fields, ...(theirs && { theirs }) };
};

/** The data of another system as one of our records. */
const readImport = (module: ModuleKey, value: unknown): MappingContent => {
  const target = findTarget(module) ?? refuse("Choose the target");
  const { theirs: given, key } = isObject(value) ? value : {};
  const theirs = readTheirSide(given);
  if (!theirs?.fields.length) return refuse("Add the source: a JSON example or its schema");
  const paths = new Set(theirs.fields.map(({ path }) => path));
  const names = new Set<string>();
  const fields = readMappedFields(value, (field, name) => {
    const label =
      target.fields.find((known) => known.name === name)?.label ?? refuse(`There is no field "${name}" here`);
    if (names.has(name)) refuse(`"${label}" is there twice`);
    names.add(name);
    const text = typeof field.text === "string" ? field.text.trim() : "";
    const rules = readRules(label, field);
    if (!text && !rules.otherwise) refuse(`Say what goes into "${label}"`);
    if (text.length > 5000) refuse(`"${label}" can have up to 5000 characters`);
    const unknown = fieldsIn(text).find((path) => !paths.has(path));
    if (unknown) refuse(`The source has no field "${unknown}"`);
    return { name, text, ...rules };
  });
  if (key && !paths.has(String(key))) refuse(`The source has no field "${key}"`);
  return { fields, theirs, ...(key ? { key: String(key) } : {}) };
};

const MAX_ANSWERS = 10;
const MAX_OPTIONS = 20;
const MAX_COLUMNS = 8;
const ANSWER_TYPES = ["text", "number", "yes_no", "choice", "table"] as const;

const readAnswers = (value: unknown): AgentAnswer[] => {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_ANSWERS) {
    return refuse(`An agent needs 1 to ${MAX_ANSWERS} answers`);
  }
  const keys = new Set<string>();
  const words = (given: unknown, name: string, longest: number) => {
    const text = typeof given === "string" ? given.trim() : "";
    return text.length > longest ? refuse(`${name} can have up to ${longest} characters`) : text;
  };
  return value.map((one) => {
    if (!isObject(one)) return refuse("An answer is not valid");
    const label = words(one.label, "The name of an answer", 60) || refuse("Give each answer a name");
    const key = String(one.key);
    if (!/^[a-z0-9_]{1,60}$/.test(key) || keys.has(key)) refuse(`Another answer is already called "${label}"`);
    keys.add(key);
    const type = ANSWER_TYPES.find((known) => known === one.type) ?? refuse(`Choose what "${label}" is`);
    const hint = words(one.hint, `The explanation of "${label}"`, 300);
    const listOf = (given: unknown, name: string, longest: number) => [
      ...new Set((Array.isArray(given) ? given : []).map((word) => words(word, name, longest)).filter(Boolean)),
    ];
    const options = type === "choice" ? listOf(one.options, `A choice of "${label}"`, 100) : [];
    const columns = type === "table" ? listOf(one.columns, `A column of "${label}"`, 60) : [];
    if (type === "choice" && (options.length < 2 || options.length > MAX_OPTIONS)) {
      refuse(`"${label}" needs 2 to ${MAX_OPTIONS} choices`);
    }
    if (type === "table" && (columns.length < 1 || columns.length > MAX_COLUMNS)) {
      refuse(`"${label}" needs 1 to ${MAX_COLUMNS} columns`);
    }
    return {
      key,
      label,
      type,
      ...(type === "choice" && { options }),
      ...(type === "table" && { columns }),
      ...(hint && { hint }),
    };
  });
};

const PARAMETERS: Record<keyof AgentParameters, { least: number; most: number }> = {
  max_tokens: { least: 100, most: LONGEST_ANSWER },
  minutes_saved: { least: 0, most: 1440 },
};

const readParameters = (value: unknown): AgentParameters => {
  if (value === undefined || value === null) return {};
  if (!isObject(value)) return refuse('Write the parameters like this: {"max_tokens": 1000}');
  // What agents had at first: a cost of their own (now one for all, see results.ts), and a temperature, which no
  // new model takes any more.
  const { hourly_cost: _cost, temperature: _temperature, ...parameters } = value;
  for (const [name, given] of Object.entries(parameters)) {
    const limits = Object.entries(PARAMETERS).find(([known]) => known === name)?.[1];
    if (!limits) return refuse(`There is no parameter "${name}". You can use: ${Object.keys(PARAMETERS).join(", ")}`);
    if (typeof given !== "number" || given < limits.least || given > limits.most) {
      refuse(`"${name}" has to be a number from ${limits.least} to ${limits.most}`);
    }
  }
  return parameters;
};

/** What the agent is for, and what its owner has to be allowed. All of it can be left out. */
const readAgentProfile = (
  module: ModuleKey,
  { description, area, type, permission, model, parameters }: Partial<AgentContent>,
) => {
  const about = typeof description === "string" ? description.trim() : "";
  if (about.length > 1000) refuse("The description can have up to 1000 characters");
  if (area && !CHOICES.agent_areas.some(({ key }) => key === area)) refuse("Choose what the agent helps with");
  if (type && !CHOICES.agent_types.some(({ key }) => key === type)) refuse("Choose what type of agent it is");
  if (permission && !permissionsFor(module).some(({ key }) => key === permission)) {
    refuse("This permission doesn't belong to what the agent is about");
  }
  // Whether the company still allows it is decided each time the agent works.
  if (model && (typeof model !== "string" || model.length > 150)) refuse("Choose an AI model from the list");
  const settings = readParameters(parameters);
  return {
    ...(about && { description: about }),
    ...(area && { area }),
    ...(type && { type }),
    ...(permission && { permission }),
    ...(model && { model }),
    ...(Object.keys(settings).length > 0 && { parameters: settings }),
  };
};

/** Whether it searches the web, and where its answers are shown. */
const readAgentReach = (module: ModuleKey, { search_web, shown_in, section, popup }: Partial<AgentContent>) => {
  if (search_web && !WEB_MODULES.includes(module)) {
    refuse("Only agents about business partners and jobs can search the web");
  }
  if (shown_in && !REPORT_PLACES.some((place) => place.key === shown_in && place.module === module)) {
    refuse("The answers can't be shown there");
  }
  if (section && !PAGE_SECTIONS[module]?.some(({ key }) => key === section)) {
    refuse("The page of this record has no such section");
  }
  return {
    ...(search_web && { search_web: true as const }),
    ...(shown_in ? { shown_in } : section && { section }),
    ...(popup && { popup: true as const }),
  };
};

const readAgentContent = (module: ModuleKey, value: unknown): AgentContent => {
  const given = isObject(value) ? value : {};
  const { instructions, answers, include, readings } = given;
  const text = typeof instructions === "string" ? instructions.trim() : "";
  if (!text) refuse("Tell the agent what to do");
  if (text.length > 5000) refuse("The instructions can have up to 5000 characters");
  const missing = fieldsIn(text).find((path) => !findField(module, path));
  if (missing) refuse(`There is no detail "${missing}" here. Choose one from "Insert a detail"`);
  const privates = Array.isArray(include) ? [...new Set(include.map(String))] : [];
  const unknown = privates.find((path) => !findField(module, path)?.isPrivate);
  if (unknown) refuse(`There is no private field "${unknown}" here`);
  const wanted = Array.isArray(readings) ? readings : [];
  return {
    instructions: text,
    answers: readAnswers(answers),
    include: privates,
    readings: readingsFor(module).flatMap(({ key }) => (wanted.includes(key) ? [key] : [])),
    ...readAgentReach(module, given),
    ...readAgentProfile(module, given),
  };
};

/**
 * An agent's answers in the automations that use it, after someone changed the
 * agent. Refuses when that takes away an answer that a later action needs.
 */
export const withNewAnswers = (name: string, actions: Action[], agentId: string, content: AgentContent): Action[] => {
  const known = new Set<string>();
  return actions.map((action) => {
    const missing = fieldsIn(JSON.stringify(action)).find(
      (path) => path.startsWith("answer.") && !known.has(path.slice("answer.".length)),
    );
    if (missing) {
      const label = actions.flatMap(keptBy).find(({ key }) => missing === `answer.${key}`)?.label ?? missing;
      throw createError(`"${name}" still uses the answer "${label}". Change that event first.`, 409);
    }
    const isIt = action.kind === "agent" && action.agent_id === agentId;
    const changed = isIt ? { ...action, keep: keptOf(content, action.keep, known) } : action;
    keptBy(changed).forEach(({ key }) => known.add(key));
    return changed;
  });
};

/** Checks the content of a template, also of one that isn't saved yet. */
export const readTemplate = async (body: Record<string, unknown>) => {
  const kind = TEMPLATE_KINDS.find((known) => known === body.kind) ?? refuse("Choose what kind of template it is");
  const module = String(body.module);
  if (!isModule(module)) return refuse("Choose what the template is about");
  if (kind === "mapping") return { kind, module, title: "", content: readMapping(module, body.content) };
  if (kind === "import") return { kind, module, title: "", content: readImport(module, body.content) };
  if (kind === "agent") return { kind, module, title: "", content: readAgentContent(module, body.content) };
  return {
    kind,
    module,
    title: readText({ module }, body.title, kind === "email" ? "The subject" : "The title", 200),
    content: await readContent(kind, module, body.content),
  };
};
