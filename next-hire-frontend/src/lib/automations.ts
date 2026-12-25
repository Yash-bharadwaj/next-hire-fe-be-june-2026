import { formatDateTime, formatDay } from "@/lib/format";
import { getStatusLabel, humanize, type StatusKind } from "@/lib/status";
import type {
  AutomationInput,
  Catalogue,
  CatalogueEvent,
  CatalogueField,
  Condition,
  Connection,
} from "@/services/automationService";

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

/** When an event happens, in words. */
export const eventText = (catalogue: Catalogue, { module, action, field: name, from, to }: CatalogueEvent): string => {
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

/** The parts of "When …, if …, send to …". */
export const automationParts = (
  catalogue: Catalogue,
  connections: Connection[],
  { event_type, match, conditions, actions }: Pick<AutomationInput, "event_type" | "match" | "conditions" | "actions">,
) => ({
  event: findEvent(catalogue, event_type)?.label,
  conditions: conditions
    .map((condition) => conditionText(catalogue, condition))
    .join(match === "any" ? " or " : " and "),
  receivers: [
    ...new Set(actions.flatMap(({ connection_id }) => connections.find(({ id }) => id === connection_id)?.name ?? [])),
  ].join(", "),
});

/** What keeps an automation from being saved, or undefined when it is complete. */
export const findGap = (catalogue: Catalogue, automation: AutomationInput): string | undefined => {
  if (!findEvent(catalogue, automation.event_type)) return "Choose what starts the automation";
  const open = automation.conditions.find(
    ({ field, operator, value }) =>
      !field || !operator || (needsValue(operator) && (value === undefined || value === "")),
  );
  if (open) return open.field ? "Finish the condition, or remove it" : "Choose what the condition looks at";
  return automation.actions.some(({ connection_id }) => !connection_id)
    ? "Choose where to send the webhook"
    : undefined;
};

/** After another event is chosen: keeps only what still fits. */
export const withEvent = (catalogue: Catalogue, automation: AutomationInput, event_type: string): AutomationInput => {
  const paths = new Set(eventFields(catalogue, findEvent(catalogue, event_type)).map(({ path }) => path));
  return {
    ...automation,
    event_type,
    conditions: automation.conditions.filter(({ field }) => !field || paths.has(field)),
    actions: automation.actions.map((action) => ({
      ...action,
      include: action.include?.filter((path) => paths.has(path)),
    })),
  };
};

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
