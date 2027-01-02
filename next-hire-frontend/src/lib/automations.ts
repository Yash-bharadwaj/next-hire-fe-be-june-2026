import { AI_MODELS_URL } from "@/lib/ai";
import { capitalize, formatCount, formatDateTime, formatDay, formatPersonName } from "@/lib/format";
import { getStatusLabel, humanize, type StatusKind } from "@/lib/status";
import { replaceAt } from "@/lib/lists";
import type {
  Action,
  ActionKind,
  AgentAction,
  Automation,
  AutomationInput,
  CallAction,
  Catalogue,
  CatalogueEvent,
  CatalogueField,
  ChangeAction,
  Choice,
  Condition,
  Connection,
  Timing,
  Wait,
  WebhookAction,
} from "@/services/automationService";
import type { TeamMember } from "@/services/recruiterService";
import {
  isMapping,
  type AgentTrigger,
  type Starter,
  type Template,
  type TemplateKind,
} from "@/services/templateService";

/** The lines of a menu that the server sent, for a dropdown. */
export const toOptions = <Key extends string>(choices: Choice<Key>[]) =>
  choices.map(({ key, label }) => ({ value: key, label }));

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

/** Every field that comes along with a record: its own, and those of what it belongs to. */
export const recordFields = (catalogue: Catalogue, moduleKey: string): FieldInfo[] =>
  catalogue.modules.find(({ key }) => key === moduleKey)?.comes_with.flatMap((key) => fieldsOf(catalogue, key)) ?? [];

/** The longer texts that an agent about this module can be allowed to read. */
export const moduleReadings = ({ modules, readings }: Catalogue, moduleKey: string) =>
  readings.filter(({ module }) => modules.find(({ key }) => key === moduleKey)?.comes_with.includes(module));

/** What an agent about this module can ask of its owner. */
export const modulePermissions = ({ modules, permissions }: Catalogue, moduleKey: string) =>
  permissions.filter(({ module }) => modules.find(({ key }) => key === moduleKey)?.comes_with.includes(module));

export const eventFields = (catalogue: Catalogue, event?: CatalogueEvent): FieldInfo[] =>
  event ? recordFields(catalogue, event.module) : [];

/** The address of the record in the app, which comes along with every event. */
const LINK: FieldInfo = {
  name: "link",
  label: "Link",
  type: "text",
  path: "record.link",
  fullLabel: "Link to the record",
};

/** All that the texts of an action can hold. */
export const textFields = (
  catalogue: Catalogue,
  event: CatalogueEvent | undefined,
  actions: Action[],
  index: number,
) => (event ? [...eventFields(catalogue, event), LINK, ...answerFields(actions, index)] : []);

/** What the actions before this one keep of an answer, which its texts can use like any other detail. */
export const answerFields = (actions: Action[], index: number): FieldInfo[] =>
  actions
    .slice(0, index)
    .flatMap((action) =>
      action.kind === "agent" || ((action.kind === "webhook" || action.kind === "call") && action.awaits_answer)
        ? (action.keep ?? [])
        : [],
    )
    .map(({ key, label }) => ({
      name: key,
      label,
      type: "text",
      path: `answer.${key}`,
      fullLabel: `Answer: ${label || "…"}`,
    }));

/** An agent in an automation, with names for its answers that no other action uses. */
export const withAgent = (action: AgentAction, agent: Template | undefined, takenKeys: string[]): AgentAction => {
  const keep = (agent?.content.answers ?? []).map(({ key: path, label }) => {
    let key = path;
    for (let number = 2; takenKeys.includes(key); number++) key = `${path.slice(0, 50)}_${number}`;
    return { key, label: key === path ? label : `${label} (${key.split("_").at(-1)})`, path };
  });
  return { ...action, agent_id: agent?.id ?? "", keep };
};

/** The actions after a change of one. The notice after a new agent says what the agent found, unless it does already. */
export const withAction = (actions: Action[], index: number, next: Action, templates: Template[]): Action[] => {
  const before = actions[index];
  const changed = replaceAt(actions, index, next);
  const notice = actions[index + 1];
  if (next.kind !== "agent" || before.kind !== "agent" || before.agent_id) return changed;
  if (notice?.kind !== "notice" || !notice.title || notice.title.includes("{{answer.")) return changed;
  const answers = templates.find(({ id }) => id === next.agent_id)?.content.answers ?? [];
  // A few words fit in a notice, a longer text doesn't.
  const short = next.keep.filter(({ path }) => answers.some(({ key, type }) => key === path && type !== "text"));
  if (!short.length) return changed;
  const found = short.slice(0, 2).map(({ key }) => `{{answer.${key}}}`);
  return replaceAt(changed, index + 1, { ...notice, title: `${notice.title}: ${found.join(", ")}` });
};

/** What an action tells a person outside, by email or through an integration. */
const textToPerson = (action: Action, connections: Connection[]) => {
  if (action.kind === "email" && action.to === "candidate") return `${action.title ?? ""} ${action.text ?? ""}`;
  if (action.kind !== "call") return "";
  const connection = connections.find(({ id }) => id === action.connection_id);
  const operation = connection?.operations.find(({ key }) => key === action.operation);
  return operation?.reaches_person ? Object.values(action.values).join(" ") : "";
};

/** Whether an action tells someone what an AI wrote. Those always wait for a yes. */
export const isWrittenByAi = (action: Action, before: Action[], connections: Connection[]) => {
  const text = textToPerson(action, connections);
  return before.some(
    ({ kind, ...one }) =>
      kind === "agent" && "keep" in one && one.keep?.some(({ key }) => text.includes(`{{answer.${key}}}`)),
  );
};

/** The templates of one kind that an event can fill. */
export const fittingTemplates = (templates: Template[], kind: TemplateKind, event?: CatalogueEvent) =>
  templates.filter(
    (template) => template.kind === kind && template.is_active && event?.modules.includes(template.module),
  );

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

/** One of our labels inside a sentence. Words like "AI" stay as they are. */
export const inSentence = (label: string) =>
  label.replace(/\S+/g, (word) => (/[A-Z].*[A-Z]/.test(word) ? word : word.toLowerCase()));

/** When an event happens, in words. */
export const eventText = (
  catalogue: Catalogue,
  { module, action, field: name, from, to, time }: CatalogueEvent,
): string => {
  if (time) return capitalize(timedText(time));
  const record = inSentence(moduleLabel(catalogue, module));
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

/** "Send an email" */
export const actionLabel = (catalogue: Catalogue, kind: ActionKind) =>
  catalogue.choices.actions.find(({ key }) => key === kind)?.label ?? humanize(kind);

/** "Submission: Status", also of a field that isn't chosen yet. */
export const fieldLabel = (catalogue: Catalogue, path: string) => findField(catalogue, path)?.fullLabel ?? "…";

/** "set Submission: Status to First Round" */
const changeText = (catalogue: Catalogue, { field, value }: ChangeAction) =>
  `set ${fieldLabel(catalogue, field)} to ${value ? choiceLabel(field, value) : "…"}`;

/** Whether one save can start both: making an offer is also a change of status. */
export const canHappenTogether = (one?: CatalogueEvent, other?: CatalogueEvent): boolean => {
  if (!one || !other || one.module !== other.module) return false;
  if (one.type === other.type) return true;
  if (one.time || other.time) return false;
  const [general, special] = one.field ? [other, one] : [one, other];
  // A new record can have the value from the start, such as a job that is published at once.
  if (!general.field) {
    if (!special.field) return false;
    const isAlsoNew = (!!special.to && !special.from) || !!special.alsoNew;
    return general.action === "updated" || (general.action === "created" && isAlsoNew);
  }
  if (general.field !== special.field) return false;
  return !general.to || !special.to || general.to.some((value) => special.to?.includes(value));
};

/** What an action can change on the records that come with an event. */
export const changeableBy = (catalogue: Catalogue, event?: CatalogueEvent) =>
  catalogue.changeable.filter(({ field }) => event?.modules.includes(field.split(".")[0]));

/** "create a task for me" */
const actionText = (catalogue: Catalogue, action: Action, { connections, team }: Names): string => {
  const later = `${action.wait ? ` after ${waitText(action.wait)}` : ""}${action.approve ? " once you say yes" : ""}`;
  switch (action.kind) {
    case "webhook": {
      const receiver = connections.find(({ id }) => id === action.connection_id)?.name;
      return `send a webhook to ${receiver ?? "another system"}${later}`;
    }
    case "call": {
      const connection = connections.find(({ id }) => id === action.connection_id);
      const what = connection?.operations.find(({ key }) => key === action.operation)?.name;
      return `${what ? `run "${what}"` : "do something"} in ${connection?.name ?? "another system"}${later}`;
    }
    case "email":
      return `send an email to ${personText(action.to, team)}${later}`;
    case "task":
      return `create a task for ${personText(action.to, team)}${later}`;
    case "notice":
      return `notify ${personText(action.to, team)}${later}`;
    case "document":
      return `create a document${later}`;
    case "agent":
      return `ask an AI agent${later}`;
    case "change":
      return `${changeText(catalogue, action)}${later}`;
  }
};

const joinWithAnd = (texts: string[]) =>
  texts.length > 1 ? `${texts.slice(0, -1).join(", ")} and ${texts.at(-1)}` : (texts[0] ?? "");

/** What starts an event or an agent, and when. */
type Start = Pick<AutomationInput, "event_type" | "timing">;

const triggerText = (catalogue: Catalogue, { event_type, timing }: Start) => {
  const event = findEvent(catalogue, event_type);
  return {
    text: event?.time ? timedText(event.time, timing) : (event?.phrase ?? event?.label),
    isMoment: event?.time?.kind === "date",
  };
};

/** "when a submission is received", or "1 day before an interview" */
export const whenText = (catalogue: Catalogue, start: Start): string => {
  const { text = "…", isMoment } = triggerText(catalogue, start);
  return isMoment ? text : `when ${text}`;
};

/** Says after saving when it will run, so that nobody looks for a task that isn't due yet. */
export const turnedOnText = (catalogue: Catalogue, automation: Start) =>
  `Turned on. It runs ${whenText(catalogue, automation)}.`;

/** What can start an agent about such a record: what happens to it comes first, then what happens to those that belong to it. */
export const startsFor = (catalogue: Catalogue, moduleKey: string): CatalogueEvent[] => {
  const fitting = catalogue.events.filter(({ action, modules }) => action !== "deleted" && modules.includes(moduleKey));
  const isOwn = ({ module }: CatalogueEvent) => module === moduleKey;
  return [...fitting.filter(isOwn), ...fitting.filter((event) => !isOwn(event))];
};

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
  const { text, isMoment } = triggerText(catalogue, { event_type, timing });
  return {
    // "1 day before an interview" starts the sentence, everything else follows the word "When".
    event: isMoment && text ? capitalize(text) : text,
    isMoment,
    conditions: conditions
      .map((condition) => conditionText(catalogue, condition))
      .join(match === "any" ? " or " : " and "),
    actions: joinWithAnd([
      ...new Set(
        actions.map((action, index) =>
          actionText(
            catalogue,
            isWrittenByAi(action, actions.slice(0, index), names.connections) ? { ...action, approve: true } : action,
            names,
          ),
        ),
      ),
    ]),
  };
};

const ACTION_WORDS: Partial<Record<ActionKind, string>> = {
  change: "new value",
  agent: "AI agent",
  call: "integration",
};

/** A name for an automation without one, such as "1 day before an interview: task and email". */
export const suggestName = (
  catalogue: Catalogue,
  { event_type, timing, actions }: Pick<AutomationInput, "event_type" | "timing" | "actions">,
  connections: Pick<Connection, "id" | "name">[] = [],
): string => {
  const event = findEvent(catalogue, event_type);
  if (!event) return "";
  const start = event.time ? capitalize(timedText(event.time, timing)) : event.label;
  const wordFor = (action: Action) =>
    (action.kind === "call" && connections.find(({ id }) => id === action.connection_id)?.name) ||
    (ACTION_WORDS[action.kind] ?? action.kind);
  const kinds = [...new Set(actions.map(wordFor))];
  return [start, joinWithAnd(kinds)].filter(Boolean).join(": ").slice(0, 120);
};

/** What a new automation starts with. */
export const newAutomation = (
  catalogue: Catalogue,
  { event = "", idea: key }: { event?: string; idea?: string },
): AutomationInput => {
  const idea = catalogue.ideas.find((one) => one.key === key);
  const event_type = idea?.event_type ?? event;
  return {
    name: idea?.name ?? "",
    event_type,
    timing: idea?.timing ?? findEvent(catalogue, event_type)?.time?.usual ?? null,
    match: "all",
    conditions: idea?.conditions ?? [],
    actions: idea?.actions ?? [],
    is_active: false,
  };
};

/** With the first agent that fits where a ready-made one leaves the choice open. */
export const withAgents = (start: AutomationInput, templates: Template[], event?: CatalogueEvent): AutomationInput => {
  const agent = fittingTemplates(templates, "agent", event)[0];
  if (!agent) return start;
  const actions = start.actions.map((action) =>
    action.kind === "agent" && !action.agent_id ? { ...action, agent_id: agent.id } : action,
  );
  return { ...start, actions };
};

/** The ready-made ones that nothing of the person's does yet. */
export const unusedIdeas = ({ ideas }: Catalogue, automations: Automation[]) =>
  ideas.filter(
    (idea) =>
      !automations.some(
        ({ event_type, actions }) =>
          event_type === idea.event_type && actions.some(({ kind }) => kind === idea.actions[0].kind),
      ),
  );

/** "About 40 minutes", "About 3.5 hours" */
export const savedText = (minutes: number): string => {
  if (!minutes) return "None yet";
  if (minutes < 60) return `About ${formatCount(minutes, "minute")}`;
  const hours = Math.round(minutes / 6) / 10;
  return `About ${hours >= 10 ? Math.round(hours) : hours} ${hours === 1 ? "hour" : "hours"}`;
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

/** The first detail in a text that isn't there to fill it, in words. */
export const unknownDetail = (text: string, fields: FieldInfo[], where = "This trigger"): string | undefined => {
  const unknown = [...text.matchAll(PLACE)].find(([, path]) => !fields.some((field) => field.path === path));
  if (unknown) return `${where} has no detail "${unknown[1]}". Take it out of the text.`;
  // Typed by hand with a name that no detail has, so people would read the brackets.
  const typed = text.replace(PLACE, "").match(/\{[^{}]+\}/)?.[0];
  return typed && `There is no detail ${typed}. Choose it under "Insert a detail", or take out the brackets.`;
};

const answerGap = ({ awaits_answer, keep = [] }: Pick<WebhookAction, "awaits_answer" | "keep">) =>
  awaits_answer && keep.some(({ label, path }) => !label.trim() || !path.trim())
    ? "Finish the detail to keep of the answer, or remove it"
    : undefined;

const webhookGap = (action: WebhookAction, fits: Fits) => {
  const { connection_id, mapping_id } = action;
  if (!connection_id) return "Choose where to send the webhook";
  if (mapping_id && !fits(mapping_id, "mapping")) return "Choose a mapping that fits this trigger";
  return answerGap(action);
};

const callGap = (action: CallAction, connections: Connection[], fields: FieldInfo[]) => {
  const connection = connections.find(({ id }) => id === action.connection_id);
  if (!connection) return "Choose the integration to use";
  const operation = connection.operations.find(({ key }) => key === action.operation);
  if (!operation) return `Choose what to do in ${connection.name}`;
  const open = operation.fields.find(
    ({ key, value, required }) => value === undefined && required && !action.values[key]?.trim(),
  );
  if (open) return `Fill in "${open.label || open.name}" for ${connection.name}`;
  return answerGap(action) ?? unknownDetail(Object.values(action.values).join(" "), fields);
};

/** Whether a template is still there, and gets all its details from the event. */
type Fits = (id: string, kind: TemplateKind) => boolean;

/** What an action still needs, or undefined when it is complete. */
const actionGap = (action: Action, fields: FieldInfo[], fits: Fits, connections: Connection[]): string | undefined => {
  if (action.wait && !(action.wait.amount >= 1)) return "Enter how long the action has to wait";
  if (action.kind === "webhook") return webhookGap(action, fits);
  if (action.kind === "call") return callGap(action, connections, fields);
  if (action.kind === "document") {
    return fits(action.template_id, "document") ? undefined : "Choose the document to create";
  }
  if (action.kind === "agent")
    return fits(action.agent_id, "agent") ? undefined : "Choose an AI agent for this trigger";
  if (action.kind === "change") {
    if (!action.field) return "Choose what has to change";
    return action.value ? undefined : "Choose the new value";
  }
  if (!action.to) return "Choose who the action is for";
  if (action.kind === "email") {
    if (action.attachment_id && !fits(action.attachment_id, "document"))
      return "Choose a document that fits this trigger";
    if (action.template_id) {
      return fits(action.template_id, "email") ? undefined : "Choose an email that fits this trigger";
    }
    if (action.title === undefined) return "Choose an email template";
  }
  const what = { email: "email a subject", task: "task a name", notice: "notice a message" }[action.kind];
  if (!action.title?.trim()) return `Give the ${what}`;
  if (action.kind === "email" && !action.text?.trim()) return "Write the email";
  return unknownDetail([action.title, action.kind === "notice" ? "" : (action.text ?? "")].join(" "), fields);
};

/** What is missing in what starts an event or an agent. */
const timingGap = (catalogue: Catalogue, { event_type, timing }: Start) => {
  const event = findEvent(catalogue, event_type);
  if (!event) return "Choose a trigger";
  if (!event.time) return undefined;
  const least = event.time.kind === "date" && timing?.direction === "after" ? 0 : 1;
  return timing && timing.amount >= least ? undefined : "Enter how much time";
};

/** What keeps an agent from being saved with this start. */
export const startGap = (catalogue: Catalogue, trigger: AgentTrigger | null) =>
  trigger ? timingGap(catalogue, trigger) : undefined;

/** An agent with another start. What its owner said besides that stays. */
export const withStart = (catalogue: Catalogue, before: AgentTrigger | null, event_type: string): AgentTrigger => ({
  event_type,
  timing: findEvent(catalogue, event_type)?.time?.usual ?? null,
  tell_me: before?.tell_me ?? true,
});

/** What an agent starts with, until its owner chooses something else. */
export const suggestedTrigger = (
  catalogue: Catalogue,
  { module, start }: Pick<Starter, "module" | "start">,
): AgentTrigger | null => {
  const { event_type, timing } = start ?? catalogue.usual_starts?.[module] ?? {};
  if (!event_type) return null;
  const usual = withStart(catalogue, null, event_type);
  return { ...usual, timing: timing ?? usual.timing };
};

/** What keeps an automation from being saved, or undefined when it is complete. */
export const findGap = (
  catalogue: Catalogue,
  automation: AutomationInput,
  templates: Template[],
  connections: Connection[],
): string | undefined => {
  const event = findEvent(catalogue, automation.event_type);
  const missing = timingGap(catalogue, automation);
  if (missing) return missing;
  const open = automation.conditions.find(
    ({ field, operator, value }) =>
      !field || !operator || (needsValue(operator) && (value === undefined || value === "")),
  );
  if (open) return open.field ? "Finish the condition, or remove it" : "Choose what the condition looks at";
  if (automation.actions.length === 0) return "Choose what has to happen";
  const fits: Fits = (id, kind) => fittingTemplates(templates, kind, event).some((template) => template.id === id);
  return automation.actions
    .map((action, index) =>
      actionGap(action, textFields(catalogue, event, automation.actions, index), fits, connections),
    )
    .find(Boolean);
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
    actions: automation.actions.flatMap((action): Action[] => {
      if (action.kind === "document" || action.kind === "agent" || action.kind === "call") return [action];
      if (action.kind === "change") return paths.has(action.field) ? [action] : [];
      if (action.kind === "webhook") return [{ ...action, include: action.include?.filter((path) => paths.has(path)) }];
      return [canBeFor(action.to, event) ? action : { ...action, to: "me" }];
    }),
  };
};

const HOURS: Record<Wait["unit"], number> = { minutes: 1 / 60, hours: 1, days: 24 };

/** A task is created at once, so one that was told to wait is due after that time instead. The server does the same. */
export const withoutTaskWait = (action: Action): Action => {
  if (action.kind !== "task" || !action.wait) return action;
  const { wait, ...task } = action;
  return { ...task, due_in_days: (task.due_in_days ?? 0) + Math.floor((wait.amount * HOURS[wait.unit]) / 24) };
};

/** An empty action of this kind, for the person most likely meant. */
export const newAction = (kind: ActionKind, event?: CatalogueEvent): Action => {
  switch (kind) {
    case "webhook":
      return { kind, connection_id: "", include: [] };
    case "call":
      return { kind, connection_id: "", operation: "", values: {} };
    case "email":
      return { kind, to: event?.can_email_candidate ? "candidate" : "me" };
    case "task":
      return { kind, to: "me", title: "", priority: "medium", due_in_days: 1 };
    case "notice":
      return { kind, to: "me", title: "" };
    case "document":
      return { kind, template_id: "" };
    case "change":
      return { kind, field: "", value: "" };
    case "agent":
      return { kind, agent_id: "", keep: [] };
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
  ticket: (id) => `/dashboard/tickets/${id}`,
  run: (id) => automationUrls.run(id),
  connection: () => automationUrls.list,
  // A key that stopped working, or a limit that is nearly reached.
  ai: () => AI_MODELS_URL,
};

/** For a menu. Something that goes through a paused one waits, so that is said. */
export const connectionLabel = ({ name, paused_at, state }: Pick<Connection, "name" | "paused_at" | "state">) => {
  if (paused_at) return `${name} (Paused)`;
  return state === "attention" ? `${name} (Needs Attention)` : name;
};

/** The connection that an action goes through. */
export const connectionIdOf = (action: Action): string | undefined =>
  action.kind === "webhook" || action.kind === "call" ? action.connection_id : undefined;

/** The page of a record that an automation was about. */
export const recordUrl = (module: string, id: string) => RECORD_PAGES[module]?.(id) ?? "/dashboard";

const SETTINGS = "/dashboard/settings";

const MANAGER = `${SETTINGS}?tab=event-manager`;

/** With what was given, and nothing for the rest. */
const withParams = (url: string, params: Record<string, string | undefined>) => {
  const known = Object.entries(params).filter((entry): entry is [string, string] => !!entry[1]);
  return known.length ? `${url}&${new URLSearchParams(known)}` : url;
};

/** The event that a list is about, from the address of the page. "new" is one that isn't saved yet. */
export const automationFilter = (params: URLSearchParams) => {
  const id = params.get("automation");
  return id && id !== "new" ? id : undefined;
};

/** The addresses of the automation screens. */
export const automationUrls = {
  list: `${SETTINGS}?tab=event-binding`,
  switchedOn: `${SETTINGS}?tab=event-binding&state=on`,
  edit: (id: string) => `${SETTINGS}?tab=event-binding&automation=${id}`,
  /** Empty, with an event, or filled in from a ready-made one. */
  create: (from: { event?: string; idea?: string } = {}) =>
    withParams(`${SETTINGS}?tab=event-binding&automation=new`, from),
  /** One of the tabs of the Event Manager. */
  view: (view: ManagerView) => (view === "events" ? MANAGER : withParams(MANAGER, { view })),
  events: (automation?: string) => withParams(MANAGER, { automation }),
  outputs: (filter: { automation?: string; status?: string } = {}) =>
    withParams(MANAGER, { view: "outputs", ...filter }),
  simulator: (event?: string) => withParams(MANAGER, { view: "simulator", type: event }),
  event: (id: string) => `${MANAGER}&event=${id}`,
  output: (id: string) => `${MANAGER}&output=${id}`,
  /** One event going through one automation. */
  run: (id: string) => `${MANAGER}&run=${id}`,
};

export const MANAGER_VIEWS = ["events", "outputs", "queue", "simulator", "types"] as const;
export type ManagerView = (typeof MANAGER_VIEWS)[number];

/** The addresses of the integrations: all of them, or one that the person describes. */
export const integrationUrls = {
  list: `${SETTINGS}?tab=integrations`,
  create: `${SETTINGS}?tab=integrations&system=new`,
  edit: (id: string) => `${SETTINGS}?tab=integrations&system=${id}`,
};

/** The addresses of the templates: mappings and AI agents have pages of their own. */
export const templateUrls = {
  list: (kind: TemplateKind) => {
    if (kind === "agent") return `${SETTINGS}?tab=ai-workbench`;
    return isMapping(kind) ? `${SETTINGS}?tab=mapping-builder` : "/dashboard/communication-manager";
  },
  edit: (kind: TemplateKind, id: string) => {
    const list = templateUrls.list(kind);
    return `${list}${list.includes("?") ? "&" : "?"}template=${id}`;
  },
  /** The window in which an AI agent is set up. */
  configure: (id: string) => `${templateUrls.list("agent")}&agent=${id}`,
  /** Brings in a file through an incoming mapping. */
  bringIn: (id: string) => `${templateUrls.edit("import", id)}&import=1`,
  /** Empty, or as a copy of an example or another template. */
  create: (kind: TemplateKind, from: { starter?: string; copy?: string } = {}) =>
    `${templateUrls.edit(kind, "new")}&${new URLSearchParams({ kind, ...from })}`,
};

/** The host of an address. The rest can work like a password, so lists and results leave it out. */
export const hostOf = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};
