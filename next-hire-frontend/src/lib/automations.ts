import { formatCount, formatDateTime, formatDay, formatPersonName } from "@/lib/format";
import { getStatusLabel, humanize, type StatusKind } from "@/lib/status";
import type {
  Action,
  ActionKind,
  AutomationInput,
  Catalogue,
  CatalogueEvent,
  CatalogueField,
  Condition,
  Connection,
  Timing,
  Wait,
} from "@/services/automationService";
import type { TeamMember } from "@/services/recruiterService";

/** Choices that already have a name elsewhere in the app get the same one here. */
const CHOICE_KINDS: Record<string, StatusKind> = {
  "job.status": "job",
  "job.job_type": "jobType",
  "candidate.availability_status": "availability",
  "submission.status": "submission",
  "interview.status": "interview",
  "interview.interview_type": "interviewType",
  "placement.status": "placement",
  "placement.placement_type": "placementType",
  "placement.work_arrangement": "workArrangement",
  "placement.onboarding_status": "onboarding",
  "client.status": "partner",
  "task.status": "task",
  "ticket.status": "ticket",
};

/** The name of one choice of a field, such as "Technical Manager Round". */
export const choiceLabel = (path: string, value: string): string => {
  const kind = CHOICE_KINDS[path] ?? (path.endsWith(".priority") ? "priority" : undefined);
  return kind ? getStatusLabel(kind, value) : humanize(value);
};

export interface FieldInfo extends CatalogueField {
  path: string;
  /** With what it belongs to, such as "Job: Priority". */
  fullLabel: string;
}

export const fieldsOf = (catalogue: Catalogue, moduleKey: string): FieldInfo[] => {
  const module = catalogue.modules.find(({ key }) => key === moduleKey);
  if (!module) return [];
  return module.fields.map((field) => ({
    ...field,
    path: `${module.key}.${field.name}`,
    fullLabel: `${module.label}: ${field.label}`,
  }));
};

export const findEvent = (catalogue: Catalogue, type: string) => catalogue.events.find((event) => event.type === type);

export const moduleLabel = (catalogue: Catalogue, key: string) =>
  catalogue.modules.find((module) => module.key === key)?.label ?? humanize(key);

/** Every field that comes along with an event: its record's own, and those of what it belongs to. */
export const eventFields = (catalogue: Catalogue, event?: CatalogueEvent): FieldInfo[] =>
  event ? event.modules.flatMap((module) => fieldsOf(catalogue, module)) : [];

export const findField = (catalogue: Catalogue, path: string) =>
  fieldsOf(catalogue, path.split(".")[0]).find((field) => field.path === path);

export const operatorsFor = (catalogue: Catalogue, field?: CatalogueField) =>
  catalogue.operators
    .filter(({ types }) => field && types.includes(field.type))
    .map(({ key, label }) => ({ value: key, label }));

export const needsValue = (operator: string) => operator !== "is_empty" && operator !== "is_not_empty";

/** A stored value the way people write it. */
export const valueText = (value: unknown, field?: FieldInfo): string => {
  if (value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length)) return "empty";
  if (Array.isArray(value)) return value.join(", ");
  switch (field?.type) {
    case "choice":
      return choiceLabel(field.path, String(value));
    case "yes_no":
      return value === true || value === "true" ? "Yes" : "No";
    case "date":
      // A day picked in a condition has no time.
      return String(value).length === 10 ? formatDay(String(value)) : formatDateTime(String(value));
    default:
      return String(value);
  }
};

/** "Job: Priority is High" */
export const conditionText = (catalogue: Catalogue, { field: path, operator, value }: Condition): string => {
  const field = findField(catalogue, path);
  const verb = catalogue.operators.find(({ key }) => key === operator)?.label ?? humanize(operator);
  if (!field || (needsValue(operator) && (value === undefined || value === ""))) return "…";
  return needsValue(operator) ? `${field.fullLabel} ${verb} ${valueText(value, field)}` : `${field.fullLabel} ${verb}`;
};

/** "1 day" */
export const waitText = ({ amount, unit }: Wait) => formatCount(amount, unit.slice(0, -1));

/** A timed event with its timing, such as "1 day before an interview". */
export const timedText = ({ phrase, kind }: { phrase: string; kind: string }, timing?: Timing | null): string => {
  if (!timing) return phrase.replace("{time}", kind === "date" ? "some time before or after" : "some time");
  if (kind === "silence") return phrase.replace("{time}", waitText(timing));
  const time = timing.amount === 0 ? "on the day of" : `${waitText(timing)} ${timing.direction}`;
  return phrase.replace("{time}", time);
};

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** When an event happens, in words. */
export const eventText = (
  catalogue: Catalogue,
  { module, action, field: name, from, to, time }: CatalogueEvent,
): string => {
  if (time) return capitalize(timedText(time));
  const record = moduleLabel(catalogue, module).toLowerCase();
  if (!name) {
    if (action === "created") return `A new ${record} is saved`;
    return action === "deleted" ? `A ${record} is deleted` : `Any detail of a ${record} changes`;
  }
  const field = findField(catalogue, `${module}.${name}`);
  const before = from === undefined ? "" : ` from ${valueText(from, field)}`;
  const after = to ? ` to ${to.map((value) => valueText(value, field)).join(" or ")}` : "";
  return `${field?.label ?? name} changes${before}${after}`;
};

/** Who the actions can be for or send to, by name. */
export interface Names {
  connections: Connection[];
  team: TeamMember[];
}

export const personText = (to: string, team: TeamMember[]): string => {
  if (to === "me") return "me";
  if (to === "recruiter") return "the job's recruiter";
  if (to === "candidate") return "the candidate";
  return formatPersonName(team.find(({ id }) => id === to)) ?? "a colleague";
};

export const ACTION_NAMES: Record<ActionKind, string> = {
  email: "Send an email",
  task: "Create a task",
  notice: "Notify a person",
  webhook: "Send a webhook",
};

/** "create a task for me" */
const actionText = (action: Action, { connections, team }: Names): string => {
  const later = action.wait ? ` after ${waitText(action.wait)}` : "";
  switch (action.kind) {
    case "webhook": {
      const receiver = connections.find(({ id }) => id === action.connection_id)?.name;
      return `send a webhook to ${receiver ?? "…"}${later}`;
    }
    case "email":
      return `send an email to ${personText(action.to, team)}${later}`;
    case "task":
      return `create a task for ${personText(action.to, team)}${later}`;
    case "notice":
      return `notify ${personText(action.to, team)}${later}`;
  }
};

const joinWithAnd = (texts: string[]) =>
  texts.length > 1 ? `${texts.slice(0, -1).join(", ")} and ${texts.at(-1)}` : (texts[0] ?? "");

/** The parts of "When …, if …, then …". */
export const automationParts = (
  catalogue: Catalogue,
  names: Names,
  {
    event_type,
    timing,
    match,
    conditions,
    actions,
  }: Pick<AutomationInput, "event_type" | "timing" | "match" | "conditions" | "actions">,
) => {
  const event = findEvent(catalogue, event_type);
  const isMoment = event?.time?.kind === "date";
  const time = event?.time && timedText(event.time, timing);
  return {
    // "1 day before an interview" starts the sentence, everything else follows the word "When".
    event: time ? (isMoment ? capitalize(time) : time) : event?.label,
    isMoment,
    conditions: conditions
      .map((condition) => conditionText(catalogue, condition))
      .join(match === "any" ? " or " : " and "),
    actions: joinWithAnd([...new Set(actions.map((action) => actionText(action, names)))]),
  };
};

/** A name for an automation without one, such as "1 day before an interview: task and email". */
export const suggestName = (
  catalogue: Catalogue,
  { event_type, timing, actions }: Pick<AutomationInput, "event_type" | "timing" | "actions">,
): string => {
  const event = findEvent(catalogue, event_type);
  if (!event) return "";
  const start = event.time ? capitalize(timedText(event.time, timing)) : event.label;
  const kinds = [...new Set(actions.map(({ kind }) => kind))];
  return [start, joinWithAnd(kinds)].filter(Boolean).join(": ").slice(0, 120);
};

const PLACE = /\{\{\s*([\w.]+)\s*\}\}/g;

/** Texts store "{{job.title}}". People see and type "{Job: Title}". */
export const toShownText = (text: string, fields: FieldInfo[]): string =>
  text.replace(PLACE, (whole, path: string) => {
    const field = fields.find((known) => known.path === path);
    return field ? `{${field.fullLabel}}` : whole;
  });

export const toStoredText = (text: string, fields: FieldInfo[]): string =>
  text.replace(/\{([^{}]+)\}/g, (whole, label: string) => {
    const field = fields.find((known) => known.fullLabel === label);
    return field ? `{{${field.path}}}` : whole;
  });

/** What an action still needs, or undefined when it is complete. */
const actionGap = (action: Action, fields: FieldInfo[]): string | undefined => {
  if (action.wait && !(action.wait.amount >= 1)) return "Enter how long the action has to wait";
  if (action.kind === "webhook") return action.connection_id ? undefined : "Choose where to send the webhook";
  if (!action.to) return "Choose who the action is for";
  const what = { email: "email a subject", task: "task a name", notice: "notice a message" }[action.kind];
  if (!action.title.trim()) return `Give the ${what}`;
  if (action.kind === "email" && !action.text.trim()) return "Write the email";
  const texts = [action.title, action.kind === "notice" ? "" : (action.text ?? "")].join(" ");
  const unknown = [...texts.matchAll(PLACE)].find(([, path]) => !fields.some((field) => field.path === path));
  return unknown && `This event has no detail "${unknown[1]}". Take it out of the text.`;
};

/** What keeps an automation from being saved, or undefined when it is complete. */
export const findGap = (catalogue: Catalogue, automation: AutomationInput): string | undefined => {
  const event = findEvent(catalogue, automation.event_type);
  if (!event) return "Choose what starts the automation";
  if (event.time) {
    const least = event.time.kind === "date" && automation.timing?.direction === "after" ? 0 : 1;
    if (!automation.timing || !(automation.timing.amount >= least)) return "Enter how much time";
  }
  const open = automation.conditions.find(
    ({ field, operator, value }) =>
      !field || !operator || (needsValue(operator) && (value === undefined || value === "")),
  );
  if (open) return open.field ? "Finish the condition, or remove it" : "Choose what the condition looks at";
  if (automation.actions.length === 0) return "Choose what has to happen";
  const fields = eventFields(catalogue, event);
  return automation.actions.map((action) => actionGap(action, fields)).find(Boolean);
};

/** Who an action can be for. An event without a job has no recruiter. */
const canBeFor = (to: string, event?: CatalogueEvent) => {
  if (to === "candidate") return !!event?.can_email_candidate;
  return to !== "recruiter" || !!event?.modules.includes("job");
};

/** After another event is chosen: keeps only what still fits. */
export const withEvent = (catalogue: Catalogue, automation: AutomationInput, event_type: string): AutomationInput => {
  const event = findEvent(catalogue, event_type);
  const paths = new Set(eventFields(catalogue, event).map(({ path }) => path));
  return {
    ...automation,
    event_type,
    timing: event?.time?.usual ?? null,
    conditions: automation.conditions.filter(({ field }) => !field || paths.has(field)),
    actions: automation.actions.map((action) => {
      if (action.kind === "webhook") return { ...action, include: action.include?.filter((path) => paths.has(path)) };
      return canBeFor(action.to, event) ? action : { ...action, to: "me" };
    }),
  };
};

/** An empty action of this kind, for the person most likely meant. */
export const newAction = (kind: ActionKind, event?: CatalogueEvent): Action => {
  switch (kind) {
    case "webhook":
      return { kind, connection_id: "", include: [] };
    case "email":
      return { kind, to: event?.can_email_candidate ? "candidate" : "me", title: "", text: "" };
    case "task":
      return { kind, to: "me", title: "", priority: "medium" };
    case "notice":
      return { kind, to: "me", title: "" };
  }
};

/** Everyone an action can be for, for a dropdown. */
export const peopleOptions = (
  kind: ActionKind,
  event: CatalogueEvent | undefined,
  team: TeamMember[],
  myId?: string,
) => [
  { value: "me", label: "Me" },
  ...["recruiter", ...(kind === "email" ? ["candidate"] : [])]
    .filter((to) => canBeFor(to, event))
    .map((to) => ({ value: to, label: capitalize(personText(to, team)) })),
  ...team.filter(({ id }) => id !== myId).map(({ id }) => ({ value: id, label: personText(id, team) })),
];

const RECORD_PAGES: Record<string, (id: string) => string> = {
  job: (id) => `/dashboard/jobs/${id}`,
  candidate: (id) => `/dashboard/candidates/${id}`,
  submission: (id) => `/dashboard/submissions/${id}`,
  interview: (id) => `/dashboard/interviews/${id}`,
  placement: (id) => `/dashboard/placements/${id}`,
  client: (id) => `/dashboard/business-partners/${id}`,
  task: () => "/dashboard/calendar",
  ticket: () => "/dashboard/tickets",
};

/** The page of a record that an automation was about. */
export const recordUrl = (module: string, id: string) => RECORD_PAGES[module]?.(id) ?? "/dashboard";

const SETTINGS = "/dashboard/settings";

/** The addresses of the automation screens. */
export const automationUrls = {
  list: `${SETTINGS}?tab=event-binding`,
  edit: (id: string) => `${SETTINGS}?tab=event-binding&automation=${id}`,
  /** Without an event, the person still has to choose one. */
  create: (event?: string) =>
    `${SETTINGS}?tab=event-binding&automation=new${event ? `&event=${encodeURIComponent(event)}` : ""}`,
  events: `${SETTINGS}?tab=event-manager`,
  activity: (automation?: string, status?: string) =>
    `${SETTINGS}?tab=event-manager&view=activity${automation ? `&automation=${automation}` : ""}${status ? `&status=${status}` : ""}`,
  run: (id: string) => `${SETTINGS}?tab=event-manager&run=${id}`,
};
