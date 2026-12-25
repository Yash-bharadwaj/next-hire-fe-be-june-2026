import type { AxiosResponse } from "axios";
import type { WithAccess } from "@/lib/access";
import { apiClient, type ApiResponse } from "@/lib/api";

export type FieldType = "text" | "choice" | "number" | "date" | "yes_no" | "list";

export interface CatalogueField {
  name: string;
  label: string;
  type: FieldType;
  /** The values of a "choice". */
  options?: string[];
  /** Personal or pay details, which are only sent when someone ticks them. */
  isPrivate?: boolean;
  /** Kept on another record, so a change of it is no event. */
  isElsewhere?: boolean;
}

export interface CatalogueModule {
  key: string;
  label: string;
  fields: CatalogueField[];
}

export type TimeUnit = "minutes" | "hours" | "days";

export interface Wait {
  amount: number;
  unit: TimeUnit;
}

/** How far from a date, or for how long nothing has happened. "On the day itself" is 0 days after. */
export interface Timing extends Wait {
  direction: "before" | "after";
}

/** An event that time brings about. */
export interface TimedEvent {
  /** The event in a sentence, with the timing in place of "{time}". */
  phrase: string;
  kind: "date" | "silence";
  units: TimeUnit[];
  usual: Timing;
}

export interface CatalogueEvent {
  /** "job.created", or "custom:…" for one the person made. */
  type: string;
  module: string;
  label: string;
  /** The modules whose fields come along with it. */
  modules: string[];
  action?: "created" | "updated" | "deleted";
  field?: string;
  from?: string;
  to?: string[];
  time?: TimedEvent;
  can_email_candidate?: boolean;
}

export interface Catalogue {
  modules: CatalogueModule[];
  events: CatalogueEvent[];
  operators: { key: string; label: string; types: FieldType[] }[];
  /** Whether the app's email account is set up. */
  can_send_email?: boolean;
}

export interface Condition {
  /** "job.priority" */
  field: string;
  operator: string;
  value?: string | number | boolean;
}

interface AnyAction {
  /** How long after the event it is done. Left out: right away. */
  wait?: Wait;
}

export interface WebhookAction extends AnyAction {
  kind: "webhook";
  connection_id: string;
  /** Private fields to send as well, such as "candidate.phone". */
  include?: string[];
}

/*
 * `to` is "me", "recruiter" (the job's), "candidate" or the id of a colleague.
 * Texts name details as "{{candidate.first_name}}".
 */

export interface EmailAction extends AnyAction {
  kind: "email";
  to: string;
  title: string;
  text: string;
}

export interface TaskAction extends AnyAction {
  kind: "task";
  to: string;
  title: string;
  text?: string;
  priority: "low" | "medium" | "high";
  due_in_days?: number;
}

export interface NoticeAction extends AnyAction {
  kind: "notice";
  to: string;
  title: string;
}

export type Action = WebhookAction | EmailAction | TaskAction | NoticeAction;
export type ActionKind = Action["kind"];

export interface AutomationInput {
  name: string;
  event_type: string;
  /** Only for an event that is about time. */
  timing?: Timing | null;
  /** Where the owner is, for the dates and times in texts. */
  time_zone?: string | null;
  match: "all" | "any";
  conditions: Condition[];
  actions: Action[];
  is_active: boolean;
}

export type RunStatus = "waiting" | "retrying" | "done" | "failed" | "not_met";

export interface Automation extends AutomationInput, WithAccess {
  id: string;
  created_at: string;
  updated_at: string;
  last_run: { id: string; status: RunStatus; created_at: string } | null;
  failed_runs: number;
}

export interface Connection extends WithAccess {
  id: string;
  name: string;
  url: string;
  auth_header_name: string | null;
  has_auth_header: boolean;
  created_at: string;
}

export interface ConnectionInput {
  name: string;
  url: string;
  /** Left out: stays as it is. Null: removed. */
  auth_header_name?: string | null;
  auth_header_value?: string;
}

/** The secret is only shown once, when it is made. */
export interface ConnectionWithSecret {
  connection: Connection;
  signing_secret: string;
}

export interface EventTypeInput {
  name: string;
  module: string;
  field: string;
  from_value?: string;
  to_value?: string;
}

/** What went wrong and what to do about it, in plain words. */
export interface RunProblem {
  code: string;
  title: string;
  advice: string;
  /** What the receiver said, for the technical details. */
  detail?: string;
}

export interface AutomationRun extends WithAccess {
  id: string;
  automation_id: string;
  automation?: { id: string; name: string; match?: AutomationInput["match"] };
  event_type: string;
  event_label: string;
  record_label: string;
  is_test: boolean;
  status: RunStatus;
  created_at: string;
  finished_at: string | null;
}

export interface RunStep {
  id: string;
  status: Exclude<RunStatus, "not_met">;
  action: Action;
  connection_name?: string;
  /** What was sent or made. */
  request: { url: string; body: string } | { to: string; title: string; text?: string } | null;
  attempts: { at: string; ms: number; status?: number; answer?: string; problem?: RunProblem }[];
  problem?: RunProblem | null;
  next_attempt_at: string | null;
  finished_at: string | null;
}

export interface AutomationRunDetail extends AutomationRun {
  /** When the event happened. Empty for a test. */
  event: { created_at: string } | null;
  context: { changes: Record<string, { from: unknown; to: unknown }>; timing?: Timing };
  checks: { condition: Condition; actual: unknown; met: boolean }[];
  steps: RunStep[];
}

export type RunStats = Record<RunStatus, number>;

/** A test waits for the receiver, who may take up to 15 seconds for each action. */
const TEST_TIMEOUT_MS = 80_000;

const read = async <T>(request: Promise<AxiosResponse<ApiResponse<T>>>): Promise<T> => (await request).data.data;

export const automationService = {
  getCatalogue: () => read(apiClient.get<Catalogue>("/automations/catalogue")),

  list: async () => (await read(apiClient.get<{ automations: Automation[] }>("/automations"))).automations,
  get: async (id: string) => (await read(apiClient.get<{ automation: Automation }>(`/automations/${id}`))).automation,
  create: async (input: AutomationInput) =>
    (await read(apiClient.post<{ automation: Automation }>("/automations", input))).automation,
  update: async (id: string, changes: Partial<AutomationInput>) =>
    (await read(apiClient.put<{ automation: Automation }>(`/automations/${id}`, changes))).automation,
  remove: (id: string) => apiClient.delete(`/automations/${id}`),
  test: async (id: string) =>
    (await read(apiClient.post<{ run: AutomationRunDetail }>(`/automations/${id}/test`, {}, TEST_TIMEOUT_MS))).run,

  listConnections: async () =>
    (await read(apiClient.get<{ connections: Connection[] }>("/automation-connections"))).connections,
  createConnection: (input: ConnectionInput) =>
    read(apiClient.post<ConnectionWithSecret>("/automation-connections", input)),
  updateConnection: async (id: string, input: ConnectionInput) =>
    (await read(apiClient.put<{ connection: Connection }>(`/automation-connections/${id}`, input))).connection,
  removeConnection: (id: string) => apiClient.delete(`/automation-connections/${id}`),
  replaceSecret: (id: string) =>
    read(apiClient.post<ConnectionWithSecret>(`/automation-connections/${id}/signing-secret`)),

  /** Gives back the event's name in the catalogue. */
  createEventType: async (input: EventTypeInput) =>
    `custom:${(await read(apiClient.post<{ eventType: { id: string } }>("/automation-event-types", input))).eventType.id}`,
  /** Takes the event's name in the catalogue, "custom:…". */
  removeEventType: (type: string) => apiClient.delete(`/automation-event-types/${type.replace("custom:", "")}`),

  getRun: async (id: string) => (await read(apiClient.get<{ run: AutomationRunDetail }>(`/automation-runs/${id}`))).run,
  getRunStats: async () => (await read(apiClient.get<{ stats: RunStats }>("/automation-runs/stats"))).stats,
  retry: async (id: string) =>
    (await read(apiClient.post<{ run: AutomationRunDetail }>(`/automation-runs/${id}/retry`))).run,
};
