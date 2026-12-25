import { col, DataTypes, fn, type Model, type ModelStatic } from "sequelize";
import { isUuid } from "../utils/uuid";
import {
  AutomationEventType,
  BusinessPartner,
  Candidate,
  Interview,
  Job,
  Placement,
  Submission,
  Task,
  Ticket,
  type AutomationEvent,
} from "../models";
import type { RuleName } from "../access/rules";
import { findCandidateEmail, findRecruiter } from "./people";
import type { FieldType, Timing } from "./types";

/**
 * Everything automations can react to. To offer another field or event, add a
 * line here: recording, conditions, sending and the app's menus all follow.
 *
 * Fields the agency keeps to itself (bill rates, commissions, AI scores,
 * ratings, notes and files) are left out on purpose, so they can't be sent.
 */

export interface ModuleField {
  name: string;
  label: string;
  type: FieldType;
  /** The values of a "choice". */
  options?: readonly string[];
  /** Personal or pay details. Only sent when the automation asks for them by name. */
  isPrivate?: boolean;
  /** Kept on another record, such as a candidate's email on their account. A change of it is no event. */
  isElsewhere?: boolean;
}

export interface Module {
  key: string;
  label: string;
  model: ModelStatic<Model>;
  /** Who may see such a record. An automation only gets records its owner may see. */
  rule: RuleName;
  fields: ModuleField[];
  /** The records it belongs to, whose fields come along: the module, and the column with its id. */
  parents: Partial<Record<ModuleKey, string>>;
  /** Reads the fields that are kept elsewhere, for the record with this id. */
  readElsewhere?: (id: string) => Promise<Record<string, unknown>>;
  /** All that is remembered of a record once it is deleted. Left out: every field. */
  keptWhenDeleted?: string[];
}

export type ModuleKey = "job" | "candidate" | "submission" | "interview" | "placement" | "client" | "task" | "ticket";

const LISTS = new Set(["required_skills", "preferred_skills", "skills"]);

export const typeOf = (model: ModelStatic<Model>, name: string): Pick<ModuleField, "type" | "options"> => {
  const { type } = model.getAttributes()[name as never] as { type: unknown };
  if (LISTS.has(name)) return { type: "list" };
  if (type instanceof DataTypes.ENUM) {
    return { type: "choice", options: (type as unknown as { values: string[] }).values };
  }
  if (type instanceof DataTypes.BOOLEAN) return { type: "yes_no" };
  if (type instanceof DataTypes.DATE || type instanceof DataTypes.DATEONLY) return { type: "date" };
  if (type instanceof DataTypes.NUMBER) return { type: "number" };
  return { type: "text" };
};

const describe = (
  key: ModuleKey,
  label: string,
  model: ModelStatic<Model>,
  rule: RuleName,
  names: Record<string, string>,
  {
    parents = {},
    privateFields = [],
    elsewhere = [],
    ...rest
  }: Partial<Pick<Module, "parents" | "readElsewhere" | "keptWhenDeleted">> & {
    privateFields?: string[];
    elsewhere?: Omit<ModuleField, "isElsewhere">[];
  } = {},
): Module => ({
  key,
  label,
  model,
  rule,
  parents,
  ...rest,
  fields: [
    ...Object.entries(names).map(([name, fieldLabel]) => ({
      name,
      label: fieldLabel,
      ...typeOf(model, name),
      ...(privateFields.includes(name) && { isPrivate: true }),
    })),
    ...elsewhere.map((field) => ({ ...field, isElsewhere: true })),
  ],
});

export const MODULES: Record<ModuleKey, Module> = {
  job: describe(
    "job",
    "Job",
    Job,
    "job.manage",
    {
      job_id: "Job number",
      title: "Title",
      status: "Status",
      priority: "Priority",
      job_type: "Job type",
      company_name: "Company",
      location: "Location",
      city: "City",
      state: "State",
      country: "Country",
      remote_work_allowed: "Remote work allowed",
      positions_available: "Open positions",
      required_skills: "Required skills",
      experience_min: "Minimum experience (years)",
      experience_max: "Maximum experience (years)",
      salary_min: "Minimum salary",
      salary_max: "Maximum salary",
      salary_currency: "Salary currency",
      vendor_eligible: "Open to vendors",
      start_date: "Start date",
      application_deadline: "Application deadline",
    },
    {
      elsewhere: [
        { name: "recruiter", label: "Recruiter", type: "text" },
        { name: "recruiter_email", label: "Recruiter's email", type: "text", isPrivate: true },
      ],
      readElsewhere: async (id) => {
        const recruiter = await findRecruiter(id);
        return { recruiter: recruiter?.name, recruiter_email: recruiter?.email };
      },
    },
  ),
  candidate: describe(
    "candidate",
    "Candidate",
    Candidate,
    "candidate.view",
    {
      candidate_id: "Candidate number",
      first_name: "First name",
      last_name: "Last name",
      location: "Location",
      availability_status: "Availability",
      experience_years: "Experience (years)",
      skills: "Skills",
      phone: "Phone",
      linkedin_url: "LinkedIn",
      current_salary: "Current salary",
      expected_salary: "Expected salary",
    },
    {
      privateFields: ["phone", "linkedin_url", "current_salary", "expected_salary"],
      elsewhere: [{ name: "email", label: "Email", type: "text", isPrivate: true }],
      readElsewhere: async (id) => ({ email: await findCandidateEmail(id) }),
      keptWhenDeleted: ["candidate_id"],
    },
  ),
  submission: describe(
    "submission",
    "Submission",
    Submission,
    "submission.view",
    {
      submission_id: "Submission number",
      status: "Status",
      submitted_at: "Submitted on",
      availability_date: "Available from",
      expected_salary: "Expected salary",
    },
    { parents: { job: "job_id", candidate: "candidate_id" }, privateFields: ["expected_salary"] },
  ),
  interview: describe(
    "interview",
    "Interview",
    Interview,
    "interview.view",
    {
      interview_id: "Interview number",
      status: "Status",
      interview_type: "Type",
      scheduled_at: "Date and time",
      duration_minutes: "Length (minutes)",
      location: "Location",
      meeting_link: "Meeting link",
    },
    { parents: { submission: "submission_id" }, privateFields: ["meeting_link"] },
  ),
  placement: describe(
    "placement",
    "Placement",
    Placement,
    "placement.view",
    {
      placement_id: "Placement number",
      status: "Status",
      placement_type: "Type",
      start_date: "Start date",
      end_date: "End date",
      location: "Location",
      work_arrangement: "Work arrangement",
      department: "Department",
      onboarding_status: "Onboarding",
      termination_date: "Ended on",
      salary: "Salary",
      salary_currency: "Salary currency",
    },
    { parents: { job: "job_id", candidate: "candidate_id" }, privateFields: ["salary"] },
  ),
  client: describe(
    "client",
    "Business partner",
    BusinessPartner,
    "client.manage",
    {
      business_partner_number: "Number",
      name: "Name",
      status: "Status",
      priority: "Priority",
      industry: "Industry",
      company_size: "Company size",
      source: "Source",
      city: "City",
      country: "Country",
      website: "Website",
      primary_email: "Email",
      primary_phone: "Phone",
    },
    { privateFields: ["primary_email", "primary_phone"] },
  ),
  task: describe("task", "Task", Task, "task.manage", {
    title: "Title",
    status: "Status",
    priority: "Priority",
    due_date: "Due date",
  }),
  ticket: describe("ticket", "Ticket", Ticket, "ticket.manage", {
    ticket_number: "Ticket number",
    title: "Title",
    status: "Status",
    priority: "Priority",
    category: "Category",
  }),
};

export const isModule = (key: string): key is ModuleKey => Object.prototype.hasOwnProperty.call(MODULES, key);

/** Which recorded changes count as an event. */
export interface EventDefinition {
  type: string;
  module: ModuleKey;
  label: string;
  action?: AutomationEvent["action"];
  /** The field that changes. With `to`: it becomes one of these, also on a new record unless `from` is given. */
  field?: string;
  from?: string;
  to?: readonly string[];
  /** What the candidate already gets from the app when this happens, so that nobody writes to them twice. */
  alreadyEmailed?: string;
  /** For an event that time brings about. What was recorded never starts it: timers.ts looks for it. */
  time?: TimedEvent;
}

export interface TimedEvent {
  /** The event in a sentence, with the person's timing in place of "{time}". */
  phrase: string;
  /** Whether the timing counts from a date, or measures how long nothing has happened. */
  kind: "date" | "silence";
  units: readonly Timing["unit"][];
  /** What the editor starts with. */
  usual: Timing;
  /** The date that the timing counts from. */
  since: string;
  /** Only records with one of these statuses, so nobody is reminded of what is over. */
  statuses: readonly string[];
  /** A later moment that counts instead of `since`, for each of these records that has one. */
  readLater?: (ids: string[]) => Promise<Map<string, Date>>;
}

const newestSubmissions = async (jobIds: string[]) => {
  const rows = (await Submission.findAll({
    where: { job_id: jobIds },
    attributes: ["job_id", [fn("MAX", col("submitted_at")), "newest"]],
    group: ["job_id"],
    raw: true,
  })) as unknown as { job_id: string; newest: string }[];
  return new Map(rows.map(({ job_id, newest }) => [job_id, new Date(newest)]));
};

const DAYS = ["days"] as const;
const SOON = ["minutes", "hours", "days"] as const;

const becomes = (field: string, ...to: string[]) => ({ field, to });

/** The name of each event stays as it is: automations and receivers refer to it. */
export const EVENTS: EventDefinition[] = [
  { type: "job.created", module: "job", label: "Job is created", action: "created" },
  { type: "job.published", module: "job", label: "Job is published", ...becomes("status", "active") },
  { type: "job.paused", module: "job", label: "Job is paused", ...becomes("status", "paused") },
  { type: "job.closed", module: "job", label: "Job is closed", ...becomes("status", "closed") },
  { type: "job.changed", module: "job", label: "Job is changed", action: "updated" },
  { type: "job.deleted", module: "job", label: "Job is deleted", action: "deleted" },

  { type: "candidate.created", module: "candidate", label: "Candidate is added", action: "created" },
  { type: "candidate.changed", module: "candidate", label: "Candidate is changed", action: "updated" },
  {
    type: "candidate.availability_changed",
    module: "candidate",
    label: "Candidate's availability changes",
    field: "availability_status",
  },
  { type: "candidate.deleted", module: "candidate", label: "Candidate is deleted", action: "deleted" },

  { type: "submission.created", module: "submission", label: "Submission is received", action: "created" },
  { type: "submission.status_changed", module: "submission", label: "Submission changes status", field: "status" },
  {
    type: "submission.shortlisted",
    module: "submission",
    label: "Submission is shortlisted",
    ...becomes("status", "shortlisted"),
  },
  { type: "submission.offered", module: "submission", label: "Offer is made", ...becomes("status", "offered") },
  { type: "submission.hired", module: "submission", label: "Candidate is hired", ...becomes("status", "hired") },
  {
    type: "submission.rejected",
    module: "submission",
    label: "Submission is rejected",
    ...becomes("status", "rejected"),
  },

  {
    type: "interview.scheduled",
    module: "interview",
    label: "Interview is scheduled",
    action: "created",
    alreadyEmailed: "The app already emails the candidate when and where the interview is, as soon as it is scheduled.",
  },
  {
    type: "interview.rescheduled",
    module: "interview",
    label: "Interview is moved",
    field: "scheduled_at",
    alreadyEmailed: "The app already emails the candidate the new time and place, as soon as the interview is moved.",
  },
  {
    type: "interview.completed",
    module: "interview",
    label: "Interview is completed",
    ...becomes("status", "completed"),
  },
  {
    type: "interview.cancelled",
    module: "interview",
    label: "Interview is cancelled",
    alreadyEmailed: "The app already emails the candidate when an interview that is still to come is cancelled.",
    ...becomes("status", "cancelled"),
  },
  {
    type: "interview.no_show",
    module: "interview",
    label: "Candidate misses the interview",
    ...becomes("status", "no_show"),
  },

  { type: "placement.created", module: "placement", label: "Placement is created", action: "created" },
  { type: "placement.started", module: "placement", label: "Placement starts", ...becomes("status", "active") },
  {
    type: "placement.ended",
    module: "placement",
    label: "Placement ends",
    ...becomes("status", "completed", "terminated"),
  },
  {
    type: "placement.onboarded",
    module: "placement",
    label: "Onboarding is completed",
    ...becomes("onboarding_status", "completed"),
  },

  { type: "client.created", module: "client", label: "Business partner is added", action: "created" },
  { type: "client.changed", module: "client", label: "Business partner is changed", action: "updated" },
  { type: "client.status_changed", module: "client", label: "Business partner changes status", field: "status" },
  { type: "client.deleted", module: "client", label: "Business partner is deleted", action: "deleted" },

  { type: "task.created", module: "task", label: "Task is created", action: "created" },
  { type: "task.completed", module: "task", label: "Task is completed", ...becomes("status", "completed") },

  { type: "ticket.created", module: "ticket", label: "Ticket is created", action: "created" },
  { type: "ticket.status_changed", module: "ticket", label: "Ticket changes status", field: "status" },

  {
    type: "interview.time",
    module: "interview",
    label: "Before or after an interview",
    time: {
      phrase: "{time} an interview",
      kind: "date",
      units: SOON,
      usual: { amount: 1, unit: "days", direction: "before" },
      since: "scheduled_at",
      statuses: ["scheduled", "in_progress", "completed"],
    },
  },
  {
    type: "submission.waiting",
    module: "submission",
    label: "Submission waits too long",
    time: {
      phrase: "a submission keeps the same status for {time}",
      kind: "silence",
      units: DAYS,
      usual: { amount: 3, unit: "days", direction: "after" },
      since: "status_changed_at",
      statuses: typeOf(Submission, "status").options!.filter((status) => !["hired", "rejected"].includes(status)),
    },
  },
  {
    type: "job.quiet",
    module: "job",
    label: "Job gets no submissions",
    time: {
      phrase: "a published job gets no submissions for {time}",
      kind: "silence",
      units: DAYS,
      usual: { amount: 7, unit: "days", direction: "after" },
      since: "status_changed_at",
      statuses: ["active"],
      readLater: newestSubmissions,
    },
  },
  {
    type: "job.deadline",
    module: "job",
    label: "Before or after an application deadline",
    time: {
      phrase: "{time} the application deadline of a job",
      kind: "date",
      units: DAYS,
      usual: { amount: 3, unit: "days", direction: "before" },
      since: "application_deadline",
      statuses: ["active"],
    },
  },
  {
    type: "placement.start",
    module: "placement",
    label: "Before or after a placement's first day",
    time: {
      phrase: "{time} the first day of a placement",
      kind: "date",
      units: DAYS,
      usual: { amount: 7, unit: "days", direction: "after" },
      since: "start_date",
      statuses: ["active", "on_hold"],
    },
  },
  {
    type: "placement.end",
    module: "placement",
    label: "Before or after a placement's last day",
    time: {
      phrase: "{time} the last day of a placement",
      kind: "date",
      units: DAYS,
      usual: { amount: 30, unit: "days", direction: "before" },
      since: "end_date",
      statuses: ["active", "on_hold", "completed"],
    },
  },
  {
    type: "task.due",
    module: "task",
    label: "Before or after a task is due",
    time: {
      phrase: "{time} the due date of an open task",
      kind: "date",
      units: DAYS,
      usual: { amount: 1, unit: "days", direction: "after" },
      since: "due_date",
      statuses: ["not_started", "in_progress"],
    },
  },
  {
    type: "ticket.waiting",
    module: "ticket",
    label: "Ticket waits too long",
    time: {
      phrase: "a ticket keeps the same status for {time}",
      kind: "silence",
      units: DAYS,
      usual: { amount: 2, unit: "days", direction: "after" },
      since: "status_changed_at",
      statuses: ["open", "in-progress"],
    },
  },
];

/** Records that belong to one record, to show as a table in a document about it. */
export interface RecordList {
  module: ModuleKey;
  label: string;
  /** The module of each record, and which of its fields and those of its parents are the columns. */
  of: ModuleKey;
  columns: string[];
  /** The column that points back, and the one to sort by. */
  link: string;
  sort: string;
}

/**
 * Only offered for the record itself, not for what belongs to it: someone who
 * may see one interview may not see all the others of that job.
 */
export const RECORD_LISTS: Record<string, RecordList> = {
  "job.submissions": {
    module: "job",
    label: "Submissions of the job",
    of: "submission",
    columns: ["candidate.first_name", "candidate.last_name", "submission.status", "submission.submitted_at"],
    link: "job_id",
    sort: "submitted_at",
  },
  "submission.interviews": {
    module: "submission",
    label: "Interviews of the submission",
    of: "interview",
    columns: ["interview.scheduled_at", "interview.interview_type", "interview.status"],
    link: "submission_id",
    sort: "scheduled_at",
  },
};

export const findList = (path: string): RecordList | undefined =>
  Object.prototype.hasOwnProperty.call(RECORD_LISTS, path) ? RECORD_LISTS[path] : undefined;

const CUSTOM = "custom:";

/** What people defined themselves, in the same form as the list above. */
export const toDefinition = (own: AutomationEventType): EventDefinition => ({
  type: `${CUSTOM}${own.id}`,
  module: own.module as ModuleKey,
  label: own.name,
  field: own.field,
  from: own.from_value ?? undefined,
  to: own.to_value === null ? undefined : [own.to_value],
});

/** The event with this name, from the list above or defined by someone. */
export const findEvent = async (type: string): Promise<EventDefinition | undefined> => {
  if (!type.startsWith(CUSTOM)) return EVENTS.find((event) => event.type === type);
  const id = type.slice(CUSTOM.length);
  const own = isUuid(id) ? await AutomationEventType.findByPk(id) : null;
  return own ? toDefinition(own) : undefined;
};

type Recorded = Pick<AutomationEvent, "module" | "action" | "changes" | "snapshot">;

const isValue = (one: unknown, other: string) => String(one).trim().toLowerCase() === other.trim().toLowerCase();

const matches = (event: EventDefinition, { module, action, changes, snapshot }: Recorded): boolean => {
  if (event.module !== module || event.time) return false;
  if (!event.field) return event.action === action;
  if (action === "deleted") return false;
  const change = changes[event.field];
  if (action === "created") {
    return !!event.to && event.from === undefined && event.to.some((value) => isValue(snapshot[event.field!], value));
  }
  if (!change || (event.from !== undefined && !isValue(change.from, event.from))) return false;
  return !event.to || event.to.some((value) => isValue(change.to, value));
};

/** The events that one recorded change amounts to: hiring someone is also a change of status. */
export const eventsIn = async (recorded: Recorded): Promise<EventDefinition[]> => {
  const own = await AutomationEventType.findAll({
    where: { module: recorded.module, field: Object.keys({ ...recorded.changes, ...recorded.snapshot }) },
  });
  return [...EVENTS, ...own.map(toDefinition)].filter((event) => matches(event, recorded));
};

/** Of these, the one that says best what happened: "is hired" rather than "changes status". */
export const mainEvent = (events: EventDefinition[]): EventDefinition | undefined => {
  const precision = ({ action, to, field }: EventDefinition) => (action === "created" ? 3 : to ? 2 : field ? 1 : 0);
  // One that somebody defined is theirs alone.
  const builtIn = events.filter(({ type }) => !type.startsWith(CUSTOM));
  return builtIn.sort((one, other) => precision(other) - precision(one))[0];
};

/** The module a condition may look at: the event's own, and all it belongs to. */
export const modulesOf = (key: ModuleKey): ModuleKey[] => [
  key,
  ...(Object.keys(MODULES[key].parents) as ModuleKey[]).flatMap(modulesOf),
];

/** Finds "job.priority" among the fields an event of this module has. */
export const findField = (module: ModuleKey, path: string): ModuleField | undefined => {
  const [owner, name] = path.split(".");
  if (!modulesOf(module).includes(owner as ModuleKey)) return undefined;
  return MODULES[owner as ModuleKey].fields.find((field) => field.name === name);
};

/** Dates as text and amounts as numbers, the same on every database. */
const toPlain = (value: unknown, type: FieldType): unknown => {
  if (value === undefined || value === null || value === "") return null;
  if (type === "date") {
    const date = new Date(value as string);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  if (type === "number") return Number(value);
  if (type === "yes_no") return Boolean(value);
  // Lists are kept as text, which is what a record's previous value still is.
  if (type === "list" && typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value;
};

/** The fields on the record itself, which are the ones that are recorded. */
export const ownFields = (key: ModuleKey) => MODULES[key].fields.filter(({ isElsewhere }) => !isElsewhere);

/** The record's own fields from the list above. */
export const plainFields = (key: ModuleKey, read: (field: string) => unknown): Record<string, unknown> =>
  Object.fromEntries(ownFields(key).map(({ name, type }) => [name, toPlain(read(name), type)]));

/** How a record is called in the activity list. */
export const labelOf = (key: ModuleKey, context: Record<string, Record<string, unknown>>): string => {
  const named = (part: Record<string, unknown> | undefined, ...fields: string[]) =>
    fields
      .map((field) => part?.[field])
      .filter(Boolean)
      .join(" ");
  const person = named(context.candidate, "first_name", "last_name");
  const job = named(context.job, "title");
  const own = context[key];
  const label =
    {
      job: job,
      candidate: person || named(own, "candidate_id"),
      client: named(own, "name"),
      task: named(own, "title"),
      ticket: named(own, "title"),
      submission: [person, job].filter(Boolean).join(", "),
      interview: [person, job].filter(Boolean).join(", "),
      placement: [person, job].filter(Boolean).join(", "),
    }[key] || MODULES[key].label;
  return label.slice(0, 250);
};
