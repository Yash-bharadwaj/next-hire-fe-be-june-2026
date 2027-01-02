import { myTimeZone } from "@/lib/here";
import type { AxiosResponse } from "axios";
import type { WithAccess } from "@/lib/access";
import { apiClient, type ApiResponse } from "@/lib/api";
import type { Operation, SignIn } from "@/services/connectionTypes";
import type { AgentAnswer, AgentTrigger, Block, FilledPlace, Paper, TemplateKind } from "@/services/templateService";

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
  /** The modules whose details come along: its own, and those of what it belongs to. */
  comes_with: string[];
}

/** One line of a menu. */
export interface Choice<Key extends string = string> {
  key: Key;
  label: string;
  description?: string;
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

export type EventSource = "app" | "time" | "incoming" | "test";

export interface CatalogueEvent {
  /** "job.created", or "custom:…" for one the person made. */
  type: string;
  module: string;
  label: string;
  /** The same inside a sentence, such as "a job is created". Timed ones have it in `time`. */
  phrase?: string;
  /** What someone who chooses it should know. */
  hint?: string;
  /** The modules whose fields come along with it. */
  modules: string[];
  action?: "created" | "updated" | "deleted";
  field?: string;
  from?: string;
  to?: string[];
  /** Also when a new record has the field from the start. */
  alsoNew?: true;
  time?: TimedEvent;
  can_email_candidate?: boolean;
  /** What the candidate already gets from the app at that moment. */
  alreadyEmailed?: string;
}

export interface ImportTarget {
  module: string;
  /** In plural, such as "Jobs". */
  label: string;
  fields: ImportTargetField[];
}

export interface ImportTargetField extends Pick<CatalogueField, "name" | "label" | "type" | "options"> {
  isRequired?: boolean;
  /** What a new record gets when there is nothing to put here. */
  usual?: string;
  hint?: string;
}

export interface Changeable {
  /** "submission.status" */
  field: string;
  options: string[];
  /** Values that nobody can take back. */
  final: string[];
}

/** A ready-made automation, to start from. */
export interface Idea extends Pick<AutomationInput, "name" | "event_type" | "timing" | "actions"> {
  key: string;
  /** The problem that it takes away. */
  problem: string;
  conditions?: Condition[];
}

export interface Catalogue {
  modules: CatalogueModule[];
  events: CatalogueEvent[];
  operators: { key: string; label: string; types: FieldType[] }[];
  /** Whether the app's email account is set up. */
  can_send_email?: boolean;
  /** Whether the app has an AI account. */
  can_use_ai?: boolean;
  /** The model that agents use, first, and those that can be chosen for one agent instead. */
  agent_models?: { id: string; label: string }[];
  /** What the menus offer besides events and details. */
  choices: {
    matches: Choice<AutomationInput["match"]>[];
    actions: Choice<ActionKind>[];
    /** What an action makes, and where an event came from. */
    formats: Choice<ActionKind>[];
    sources: Choice<EventSource>[];
    units: Choice<TimeUnit>[];
    priorities: Choice<TaskAction["priority"]>[];
    templates: Choice<TemplateKind>[];
    blocks: Choice<Block["type"]>[];
    paper_sizes: Choice<Paper["size"]>[];
    paper_directions: Choice<Paper["direction"]>[];
    /** What a mapping can do with a value on its way. */
    changes: Choice[];
    /** How often new records can be fetched. The key is in minutes. */
    fetch_every: Choice[];
    /** What an AI agent can answer with. */
    answers: Choice<AgentAnswer["type"]>[];
    /** The parts of the business that AI agents help with, each with the record that a new one reads. */
    agent_areas: (Choice & { module: string })[];
    /** What sort of work an AI agent does. */
    agent_types: Choice[];
  };
  /** What an AI agent can ask of its owner before it runs. */
  permissions: { key: string; module: string; label: string }[];
  /** The records about which an AI agent can search the web, and where its answers can be shown. */
  web_modules: string[];
  report_places: { key: string; module: string; label: string }[];
  /** The tabs of a record's page that can hold the answers of an agent, by module. The first is the usual one. */
  page_sections?: Record<string, Choice[]>;
  /** What most often starts an AI agent, by the module that it is about. Missing for the minutes in which the app is updated before the server. */
  usual_starts?: Record<string, Pick<AgentTrigger, "event_type" | "timing">>;
  /** Longer texts that an AI agent can be allowed to read. */
  readings: { key: string; module: string; label: string }[];
  /** What data from outside can become, with the fields that it can fill. */
  imports: ImportTarget[];
  /** Lists of records that a template about this module can show. */
  lists: { key: string; module: string; label: string }[];
  /** What an action can change on a record. */
  changeable: Changeable[];
  ideas: Idea[];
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
  /** It is prepared, and only done once the person says yes. */
  approve?: boolean;
}

/** A detail to keep from a receiver's answer, for the actions that come after. */
export interface KeptDetail {
  /** How texts refer to it: "{{answer.detail_1}}". */
  key: string;
  label: string;
  /** Where it is in the answer, such as "data.employee.id". */
  path: string;
}

export interface WebhookAction extends AnyAction {
  kind: "webhook";
  connection_id: string;
  /** Private fields to send as well, such as "candidate.phone". */
  include?: string[];
  /** Sends only our details under the receiver's own names. */
  mapping_id?: string;
  /** The actions after it wait for the receiver's answer. */
  awaits_answer?: boolean;
  keep?: KeptDetail[];
}

/** Does something in a connected system. */
export interface CallAction extends AnyAction {
  kind: "call";
  connection_id: string;
  /** The key of what it does there. */
  operation: string;
  /** A text for each field that the automation fills in, by the key of the field. */
  values: Record<string, string>;
  awaits_answer?: boolean;
  keep?: KeptDetail[];
}

/*
 * `to` is "me", "recruiter" (the job's), "candidate" or the id of a colleague.
 * Texts name details as "{{candidate.first_name}}".
 */

export interface EmailAction extends AnyAction {
  kind: "email";
  to: string;
  /** Either a template, or a subject and text of its own. */
  template_id?: string;
  title?: string;
  text?: string;
  /** A document that comes along as a PDF. */
  attachment_id?: string;
  /** Also at night, when candidates normally get no emails. */
  at_night?: boolean;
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

export interface DocumentAction extends AnyAction {
  kind: "document";
  template_id: string;
}

/** Gives a field of the record, or of what it belongs to, another value. */
export interface ChangeAction extends AnyAction {
  kind: "change";
  /** "submission.status" */
  field: string;
  value: string;
}

/** Lets an AI agent read the record. The actions after it wait for its answers. */
export interface AgentAction extends AnyAction {
  kind: "agent";
  agent_id: string;
  /** Its answers, which later texts can use. The server has the last word on them. */
  keep: KeptDetail[];
}

export type Action =
  WebhookAction | CallAction | EmailAction | TaskAction | NoticeAction | DocumentAction | ChangeAction | AgentAction;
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

export type RunStatus = "waiting" | "retrying" | "to_approve" | "done" | "failed" | "skipped" | "not_met";

export interface Automation extends AutomationInput, WithAccess {
  id: string;
  created_at: string;
  updated_at: string;
  last_run: { id: string; status: RunStatus; created_at: string } | null;
  /** The last 30 days, without tests. */
  results: AutomationResults;
  version: number;
  /** Colleagues can take a copy. */
  is_shared: boolean;
  /** The AI agent that it lets start by itself. It is changed there. */
  agent_id: string | null;
}

export interface AutomationResults {
  /** Events that met its conditions, and those that didn't. */
  ran: number;
  not_met: number;
  done: number;
  failed: number;
  /** Actions that were done, and about how long a person would have taken. */
  actions: number;
  saved_minutes: number;
}

/** A colleague's automation, to take a copy of. */
export interface SharedAutomation extends Omit<AutomationInput, "is_active" | "time_zone"> {
  id: string;
  shared_by: string;
  /** Its event, which can be one that the colleague made. */
  event?: CatalogueEvent;
  /** The person has a copy already, and the colleague changed theirs since. */
  taken: boolean;
  is_newer: boolean;
}

/** One change of an automation or template, and how it was afterwards. */
export interface Version<Content> {
  id: string;
  number: number;
  what: "created" | "changed" | "turned_on" | "turned_off";
  parts: string[];
  content: Content;
  changed_by: string | null;
  created_at: string;
}

export interface Connection extends WithAccess {
  id: string;
  name: string;
  url: string;
  /** The key of what it connects to. */
  integration: string;
  sign_in: SignIn | null;
  has_secret: boolean;
  /** How it is doing. Only in the list. */
  state?: "connected" | "attention" | "untested" | "off";
  /** Whether messages about events can be sent to it as they are. */
  takes_events: boolean;
  /** What can be done there. */
  operations: Operation[];
  created_at: string;
  /** Since when it is paused, because too much went wrong, and what that was. */
  paused_at: string | null;
  paused_by: RunProblem | null;
}

export interface ConnectionInput {
  /** The key of what it connects to. Left out: the server sees it by the address. */
  integration?: string;
  name: string;
  url: string;
  sign_in?: SignIn;
  /** Left out: stays as it is. */
  secret?: string;
  /** Only of an integration that the person describes. */
  operations?: Operation[];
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

interface ChangedRecord {
  change: { field: string; from: string; to: string };
}

interface AgentWork {
  /** What it was told, what it read, and what it said once it did. */
  agent: { instructions: string; data: string; answers?: FilledPlace[] };
}

interface SentWebhook {
  method?: string;
  url: string;
  body: string;
}

interface SentMessage {
  to?: string;
  to_email?: string;
  title: string;
  text?: string;
  /** A finished page, and one that came along as a PDF. `outputService.getFile` loads them. */
  document?: { title: string; paper?: Paper; blocks: { type: string; text?: string }[] };
  attachment?: { title: string; paper?: Paper };
}

/** Which finished page of an output: its own, or the one attached to it. */
export type PagePart = "document" | "attachment";

/** What one action of a run made or will make. */
export interface Output extends WithAccess {
  id: string;
  /** Its name for people. */
  number: number | null;
  kind: ActionKind;
  /** "Email with PDF" */
  format: string;
  action: Action;
  /** The names of the person or connection it goes to and of its template, as they were at the time. */
  receiver: string | null;
  template: string | null;
  /** "planned": only in a simulation, where nothing is done. */
  status: Exclude<RunStatus, "not_met"> | "planned";
  problem?: RunProblem | null;
  /** Attempts after the first. */
  retries: number;
  /** How long the work itself took. */
  ms: number | null;
  created_at: string;
  next_attempt_at: string | null;
  finished_at: string | null;
}

/** An output with all that was sent and answered. */
export interface RunStep extends Output {
  /** What was sent or made, or will be after a yes. */
  request: ({ places?: FilledPlace[] } & (SentWebhook | SentMessage | ChangedRecord | AgentWork)) | null;
  attempts: { at: string; ms: number; status?: number; answer?: string; problem?: RunProblem }[];
  /** Only in a simulation: its finished pages, and what would hold it back. */
  pages?: Partial<Record<PagePart, string>>;
  waits_for?: "to_approve" | "details_missing" | "night";
}

export interface AutomationRunDetail extends AutomationRun {
  /** The event that started it. Empty for runs from before every start had one. */
  event: { id: string; number: number | null; created_at: string } | null;
  context: { changes: RecordedChanges; timing?: Timing };
  checks: { condition: Condition; actual: unknown; met: boolean }[];
  steps: RunStep[];
}

export type RecordedChanges = Record<string, { from: unknown; to: unknown }>;

/** A record and other values than it has, to try an event with. */
export interface Sample {
  record_id?: string;
  values?: Record<string, string>;
}

/** A test waits for the receiver, who may take up to 15 seconds for each action. */
const TEST_TIMEOUT_MS = 80_000;

export const read = async <T>(request: Promise<AxiosResponse<ApiResponse<T>>>): Promise<T> => (await request).data.data;

export const automationService = {
  getCatalogue: () => read(apiClient.get<Catalogue>("/automations/catalogue")),

  list: async () => (await read(apiClient.get<{ automations: Automation[] }>("/automations"))).automations,
  get: async (id: string) => (await read(apiClient.get<{ automation: Automation }>(`/automations/${id}`))).automation,
  create: async (input: AutomationInput) =>
    (await read(apiClient.post<{ automation: Automation }>("/automations", input))).automation,
  update: async (id: string, changes: Partial<AutomationInput & Pick<Automation, "is_shared">>) =>
    (await read(apiClient.put<{ automation: Automation }>(`/automations/${id}`, changes))).automation,
  remove: (id: string) => apiClient.delete(`/automations/${id}`),
  listVersions: async (id: string) =>
    (await read(apiClient.get<{ versions: Version<AutomationInput>[] }>(`/automations/${id}/versions`))).versions,
  listShared: async () => (await read(apiClient.get<{ shared: SharedAutomation[] }>("/automations/shared"))).shared,
  /** Of an own one, or of one that a colleague shares. The copy is off. */
  copy: async (id: string) =>
    (
      await read(
        apiClient.post<{ automation: Automation }>(`/automations/${id}/copy`, {
          time_zone: myTimeZone(),
        }),
      )
    ).automation,
  /** Without a sample it uses the person's newest record. */
  test: async (id: string, sample: Sample = {}) =>
    (await read(apiClient.post<{ run: AutomationRunDetail }>(`/automations/${id}/test`, sample, TEST_TIMEOUT_MS))).run,

  listConnections: async () =>
    (await read(apiClient.get<{ connections: Connection[] }>("/automation-connections"))).connections,
  createConnection: (input: ConnectionInput) =>
    read(apiClient.post<ConnectionWithSecret>("/automation-connections", input)),
  updateConnection: async (id: string, input: ConnectionInput) =>
    (await read(apiClient.put<{ connection: Connection }>(`/automation-connections/${id}`, input))).connection,
  /** Goes on with one that paused itself, and gives back what the server says about it. */
  pauseConnection: (id: string) => apiClient.post(`/automation-connections/${id}/pause`),
  resumeConnection: async (id: string) =>
    (await apiClient.post(`/automation-connections/${id}/resume`)).data.message ?? "Turned on again",
  removeConnection: (id: string) => apiClient.delete(`/automation-connections/${id}`),
  replaceSecret: (id: string) =>
    read(apiClient.post<ConnectionWithSecret>(`/automation-connections/${id}/signing-secret`)),

  /** Gives back the event's name in the catalogue. */
  createEventType: async (input: EventTypeInput) =>
    `custom:${(await read(apiClient.post<{ eventType: { id: string } }>("/automation-event-types", input))).eventType.id}`,
  /** Takes the event's name in the catalogue, "custom:…". */
  removeEventType: (type: string) => apiClient.delete(`/automation-event-types/${type.replace("custom:", "")}`),

  getRun: async (id: string) => (await read(apiClient.get<{ run: AutomationRunDetail }>(`/automation-runs/${id}`))).run,
  retry: async (id: string) =>
    (await read(apiClient.post<{ run: AutomationRunDetail }>(`/automation-runs/${id}/retry`))).run,
};
