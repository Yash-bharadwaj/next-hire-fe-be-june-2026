import type { AiUse } from "../ai/gateway";
import type { WebSources } from "./agents";
import type { TextStyleName } from "./textStyles";

/** `{ status: { from: "active", to: "closed" } }` */
export type RecordedChanges = Record<string, { from: unknown; to: unknown }>;

/** The data of a run: the record by its module name, what it belongs to, and what changed. */
export type AutomationContext = Record<string, Record<string, unknown>> & { changes: RecordedChanges };

export const OPERATORS = {
  is: { label: "is", types: ["text", "choice", "number", "yes_no"] },
  is_not: { label: "is not", types: ["text", "choice", "number", "yes_no"] },
  contains: { label: "contains", types: ["text", "list"] },
  not_contains: { label: "does not contain", types: ["text", "list"] },
  more_than: { label: "is more than", types: ["number"] },
  less_than: { label: "is less than", types: ["number"] },
  before: { label: "is before", types: ["date"] },
  after: { label: "is after", types: ["date"] },
  is_empty: { label: "is empty", types: ["text", "choice", "number", "date", "list"] },
  is_not_empty: { label: "is not empty", types: ["text", "choice", "number", "date", "list"] },
} as const;

export type Operator = keyof typeof OPERATORS;
export type FieldType = "text" | "choice" | "number" | "date" | "yes_no" | "list";

export interface Condition {
  /** "job.priority": the module and its field. */
  field: string;
  operator: Operator;
  /** Not used by "is empty" and "is not empty". */
  value?: string | number | boolean;
}

/** How far from a date, or for how long nothing has happened. "On the day itself" is 0 days after. */
export interface Timing {
  amount: number;
  unit: "minutes" | "hours" | "days";
  direction: "before" | "after";
}

interface AnyAction {
  /** How long after the event it is done. Left out: right away. */
  wait?: Pick<Timing, "amount" | "unit">;
  /** It is prepared, and only done once the owner says yes. */
  approve?: true;
}

/** A detail to keep from a receiver's answer, for the actions that come after. */
export interface KeptDetail {
  /** How texts refer to it: "{{answer.employee_number}}". */
  key: string;
  label: string;
  /** Where it is in the answer, such as "data.employee.id". */
  path: string;
}

export interface WebhookAction extends AnyAction {
  kind: "webhook";
  connection_id: string;
  /** Private fields to send as well, such as "candidate.phone". They are left out unless named here. */
  include?: string[];
  /** Our details under the receiver's own names. Then only those are sent. */
  mapping_id?: string;
  /** The actions after it wait until the receiver has answered. */
  awaits_answer?: true;
  keep?: KeptDetail[];
}

/**
 * How a system knows who is calling. The secret that belongs to it, such as the
 * key or the password, is kept apart from it and encrypted.
 */
export type SignIn =
  | { type: "none" | "bearer" }
  | { type: "header" | "query"; name: string }
  | { type: "basic"; username: string }
  /** OAuth for programs: the secret buys a pass that is valid for a short time. */
  | { type: "client"; token_url: string; client_id: string; scope?: string };

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/** One value of a call: always the same, or filled in by each automation. */
export interface OperationField {
  /** How an automation refers to it. */
  key: string;
  in: "path" | "query" | "header" | "body";
  /** "employee.first_name" is a field inside another, and "lines.0.text" one in the first entry of a list. */
  name: string;
  /** What is always sent. Left out: the automation fills it in, under `label`. */
  value?: unknown;
  label?: string;
  type?: "text" | "number" | "yes_no" | "date" | "list";
  required?: true;
  hint?: string;
  /** For a text of several lines. */
  long?: true;
  change?: Change;
  /** How the system reads the text. Only for ready-made ones. See textStyles.ts. */
  writes?: TextStyleName;
}

/** Something that can be done in a connected system, such as "Create an employee". */
export interface Operation {
  key: string;
  name: string;
  method: (typeof METHODS)[number];
  /** After the address of the system: "/employees/{id}". Empty when the address is all there is. */
  path: string;
  /** How the body is written. Left out: JSON. */
  format?: "form";
  fields: OperationField[];
  /** Where the details of its answer are, as a test found them. */
  answer?: string[];
  /** It writes to a person outside the team, who should not read what an AI wrote before someone checked it. */
  reaches_person?: true;
  /**
   * What to do instead when the system answers 409, because it has the record
   * already: usually to change that one. The body is the same. The path can
   * name fields by their key, such as "/contacts/{email}".
   */
  if_there?: { method: (typeof METHODS)[number]; path: string; query?: Record<string, string> };
}

/** Does something in a connected system. */
export interface CallAction extends AnyAction {
  kind: "call";
  connection_id: string;
  operation: string;
  /** A text for each field of the operation that isn't always the same, by its key. */
  values: Record<string, string>;
  /** The actions after it wait until the system has answered. */
  awaits_answer?: true;
  keep?: KeptDetail[];
}

/** Who an action is for: the automation's owner, the job's recruiter, or the id of someone in the team. */
export type Person = "me" | "recruiter" | (string & {});

/*
 * Texts can hold fields, as in "Call {{candidate.first_name}}". See texts.ts.
 */

export interface TaskAction extends AnyAction {
  kind: "task";
  to: Person;
  title: string;
  text?: string;
  priority: "low" | "medium" | "high";
  /** How many days after it is made the task is due. */
  due_in_days?: number;
}

export interface NoticeAction extends AnyAction {
  kind: "notice";
  to: Person;
  title: string;
}

export interface EmailAction extends AnyAction {
  kind: "email";
  to: Person | "candidate";
  /** Either a template, or a subject and text of its own. */
  template_id?: string;
  title?: string;
  text?: string;
  /** A document template whose document comes along as a PDF. */
  attachment_id?: string;
  /** Also between evening and morning, when candidates normally get no emails. */
  at_night?: true;
}

export interface DocumentAction extends AnyAction {
  kind: "document";
  template_id: string;
}

/** Gives a field of the record, or of what it belongs to, another value. See changeable.ts. */
export interface ChangeAction extends AnyAction {
  kind: "change";
  /** "submission.status" */
  field: string;
  value: string;
}

/** Lets one of the owner's AI agents read the record. Later actions can use what it answers. */
export interface AgentAction extends AnyAction {
  kind: "agent";
  agent_id: string;
  /** Its answers by name, as they were when this was saved or the agent changed. */
  keep: KeptDetail[];
}

/** The connection that an action goes through, which is empty until someone chose one. */
export const connectionIdOf = (action: Action): string | undefined =>
  action.kind === "webhook" || action.kind === "call" ? action.connection_id : undefined;

/** Whether the actions after it can use what it answers. */
export const awaitsAnswer = (action: Action): boolean =>
  action.kind === "agent" || ((action.kind === "webhook" || action.kind === "call") && !!action.awaits_answer);

export const TIME_UNITS: Record<Timing["unit"], number> = { minutes: 60_000, hours: 3_600_000, days: 86_400_000 };

/** What an automation does. */
export type Action =
  WebhookAction | TaskAction | NoticeAction | EmailAction | DocumentAction | ChangeAction | AgentAction | CallAction;
export type ActionKind = Action["kind"];

/** One place of a template or mapping, with what filled it. Null: the record has no such detail. */
export interface FilledPlace {
  name: string;
  value: string | null;
  /** Only for an answer that is a table, which `value` holds as lines of text. */
  table?: { columns: string[]; rows: string[][] };
}

/** A part of an email or document. Its texts can hold fields. */
export type Block =
  | { type: "heading" | "text"; text: string }
  | { type: "details"; rows: { label: string; text: string }[] }
  /** The entries of a list field, or the records of a list. See RECORD_LISTS in catalogue.ts. */
  | { type: "list"; list: string }
  /** A QR code of a text, such as the link of an interview. */
  | { type: "code"; text: string; label?: string }
  /** A table that the person filled in, such as the parts of a salary. */
  | { type: "table"; columns: string[]; rows: string[][] }
  | { type: "line" };

export interface Paper {
  size: "A4" | "Letter";
  direction: "portrait" | "landscape";
}

export interface TemplateContent {
  blocks: Block[];
  /** Above and below a document, such as the agency's address. */
  header?: string;
  footer?: string;
  paper?: Paper;
  /** The id of a picture at the top. */
  logo?: string;
  /** A document of somebody's own design, as HTML. It takes the place of the blocks. See documents/ownPage.ts. */
  page?: string;
}

/** Where an agent can show its answers: in "What's New" of a client. */
export type ReportPlace = "whats_new";

/** One thing that an agent has to say. */
export interface AgentAnswer {
  /** How texts refer to it: "{{answer.summary}}". */
  key: string;
  label: string;
  type: "text" | "number" | "yes_no" | "choice" | "table";
  /** Only for a choice. */
  options?: string[];
  /** Only for a table. */
  columns?: string[];
  /** What the AI should know about it, such as "0 to 100". */
  hint?: string;
}

export interface AgentContent {
  /** What it does. Details of the record can stand in it, as in "News about {{client.name}}". */
  instructions: string;
  answers: AgentAnswer[];
  /** It looks things up on the web first. See WEB_MODULES in agents.ts. */
  search_web?: true;
  /** Its answers have a place of their own on the page of a record. See agentReports.ts. */
  shown_in?: ReportPlace;
  /** The tab of the record's page on which its answers are. See PAGE_SECTIONS in agents.ts. */
  section?: string;
  /** Its answer also opens in a popup when somebody asks it. */
  popup?: true;
  /** Private fields it may read, such as "candidate.expected_salary". */
  include?: string[];
  /** Longer texts it may read. See READINGS in agents.ts. */
  readings?: string[];
  /** What it does, for the person who looks through the agents. */
  description?: string;
  /** The part of the business it helps with. See `agent_areas` in choices.ts. */
  area?: string;
  /** What sort of work it does. See `agent_types` in choices.ts. */
  type?: string;
  /** What its owner has to be allowed for it to run. See PERMISSIONS in agents.ts. */
  permission?: string;
  /** Another AI model than the one the company uses for agents. Counts for as long as the company allows it. */
  model?: string;
  parameters?: AgentParameters;
}

/** When an agent starts by itself. See agentTriggers.ts. */
export interface AgentTrigger {
  event_type: string;
  /** Only for an event that is about time. */
  timing?: Timing | null;
  /** Its owner hears about each answer. */
  tell_me: boolean;
}

/** The fine settings of an agent, which its owner writes as JSON. */
export interface AgentParameters {
  /** How long its answers can be. */
  max_tokens?: number;
  /** How long a person takes for the same work. */
  minutes_saved?: number;
}

/** What a template holds, by its kind. */
export type AnyContent = TemplateContent | MappingContent | AgentContent;

/** What can be done with a value on its way to a field. See CHANGES in mappings/changes.ts. */
export type Change =
  | "plain"
  | "upper"
  | "lower"
  | "first_number"
  | "last_number"
  | "cents"
  | "before_comma"
  | "after_comma"
  | "first_word"
  | "other_words"
  | "day_first"
  | "month_first"
  | "escape"
  | "plain_links";

/** A field that gets a value: from details in its text, a fixed text, or both. */
export interface MappedField {
  name: string;
  text: string;
  change?: Change;
  /** Their word for something, and ours. */
  values?: { from: string; to: string }[];
  /** For when there is nothing to put there. */
  otherwise?: string;
}

export type TheirType = "text" | "number" | "yes_no" | "date" | "list";
export type TheirValue = string | number | boolean | null | (string | number | boolean)[];

/** A field of another system's data. */
export interface TheirField {
  path: string;
  type: TheirType;
  example?: TheirValue;
  required?: boolean;
  /** The values it can have, when their schema says so. */
  options?: string[];
}

/** How the data of another system looks. */
export interface Theirs {
  fields: TheirField[];
  /** Where the records are in a file. "" is the whole file. See mappings/theirs.ts. */
  list: string;
}

/**
 * Links two sides. Going out ("mapping"), the fields have the receiver's names
 * and the texts hold our details. Coming in ("import"), the fields are ours
 * and the texts hold theirs.
 */
export interface MappingContent {
  fields: MappedField[];
  theirs?: Theirs;
  /** Coming in: their field that tells records apart, so that the same one isn't added twice. */
  key?: string;
}

export type FilledBlock =
  | Exclude<Block, { type: "list" }>
  | { type: "bullets"; items: string[] }
  /** What the receiver of an email of the app itself should do. */
  | { type: "button"; label: string; url: string };

/** A finished email or document, kept as it was so that it can always be shown again. */
export interface FilledDocument extends Omit<TemplateContent, "blocks"> {
  title: string;
  blocks: FilledBlock[];
}

declare const isShown: unique symbol;
/**
 * An address without what has to stay secret in it. Only shownAddress() in
 * calls.ts makes one, so the real address can't be kept or shown by mistake.
 */
export type ShownAddress = string & { readonly [isShown]: true };

/** What an action sent or made, for the run's page. */
export type ActionRequest = { places?: FilledPlace[] } & (
  | { url: ShownAddress; body: string; method?: Operation["method"] }
  | {
      to?: string;
      to_email?: string;
      title: string;
      text?: string;
      document?: FilledDocument;
      attachment?: FilledDocument;
    }
  | { change: { field: string; from: string; to: string } }
  /** What the agent was told, what it read, and what it said, which is empty until it did. */
  | { agent: { instructions: string; data: string; answers?: FilledPlace[]; web?: WebSources } }
);

export type ProblemCode =
  | "timeout"
  | "unreachable"
  | "unknown_address"
  | "unsafe_address"
  | "bad_certificate"
  | "server_error"
  | "too_many"
  | "refused_key"
  | "not_found"
  | "gone"
  | "moved"
  | "rejected"
  | "no_connection"
  | "no_operation"
  | "no_unique_id"
  | "value_missing"
  | "sign_in_failed"
  | "calendar_signed_out"
  | "not_allowed"
  | "maybe_arrived"
  | "nothing_used"
  | "no_records"
  | "no_access"
  | "no_permission"
  | "turned_off"
  | "no_person"
  | "email_off"
  | "email_failed"
  | "email_unverified"
  | "email_limit"
  | "no_template"
  | "to_approve"
  | "details_missing"
  | "declined"
  | "cancelled"
  | "opted_out"
  | "night"
  | "not_reached"
  | "newer"
  | "no_record"
  | "already_so"
  | "already_there"
  | "not_possible"
  | "paused"
  | "ai_off"
  | "ai_key"
  | "ai_credit"
  | "ai_model"
  | "ai_search"
  | "ai_busy"
  | "ai_failed"
  | "ai_limit"
  | "ai_budget"
  | "internal";

export interface RunProblem {
  code: ProblemCode;
  /** What the receiver or the network said, for the technical details. */
  detail?: string;
  /** What to do about it in this very system, when that is known. */
  advice?: string;
}

export interface StepAttempt {
  at: string;
  /** How long it took, in milliseconds. */
  ms: number;
  /** The receiver's answer, if there was one. */
  status?: number;
  answer?: string;
  /** What the AI used for it: more than one entry when it had to be asked again. */
  ai?: AiUse[];
  problem?: RunProblem;
}
