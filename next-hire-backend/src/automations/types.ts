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
}

export interface WebhookAction extends AnyAction {
  kind: "webhook";
  connection_id: string;
  /** Private fields to send as well, such as "candidate.phone". They are left out unless named here. */
  include?: string[];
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
  title: string;
  text: string;
}

export const TIME_UNITS: Record<Timing["unit"], number> = { minutes: 60_000, hours: 3_600_000, days: 86_400_000 };

/** What an automation does. AI agents become a further kind of this. */
export type Action = WebhookAction | TaskAction | NoticeAction | EmailAction;
export type ActionKind = Action["kind"];

/** What an action sent or made, for the run's page. */
export type ActionRequest = { url: string; body: string } | { to: string; title: string; text?: string };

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
  | "no_access"
  | "turned_off"
  | "no_person"
  | "email_off"
  | "email_failed"
  | "email_limit"
  | "internal";

export interface RunProblem {
  code: ProblemCode;
  /** What the receiver or the network said, for the technical details. */
  detail?: string;
}

export interface StepAttempt {
  at: string;
  /** How long it took, in milliseconds. */
  ms: number;
  /** The receiver's answer, if there was one. */
  status?: number;
  answer?: string;
  problem?: RunProblem;
}
