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

/** What an automation does. Messages and AI agents become further kinds of this. */
export interface Action {
  kind: "webhook";
  connection_id: string;
  /** Private fields to send as well, such as "candidate.phone". They are left out unless named here. */
  include?: string[];
}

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
