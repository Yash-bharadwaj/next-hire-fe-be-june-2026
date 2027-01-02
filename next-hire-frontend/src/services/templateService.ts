import { hereAndNow } from "@/lib/here";
import type { AxiosResponse } from "axios";
import type { WithAccess } from "@/lib/access";
import type { RunProblem, Timing, Version } from "@/services/automationService";
import { AI_TIMEOUT_MS, apiClient, type ApiResponse } from "@/lib/api";

/** An "import" is a mapping for data that comes in, a "mapping" is one for data that goes out. */
export type TemplateKind = "email" | "document" | "import" | "mapping" | "agent";

export const isMapping = (kind: TemplateKind) => kind === "import" || kind === "mapping";

/** A part of an email or document. Its texts can hold details, as in "{{job.title}}". */
export type Block =
  | { type: "heading" | "text"; text: string }
  | { type: "details"; rows: DetailRow[] }
  | { type: "list"; list: string }
  | { type: "code"; text: string; label?: string }
  /** One that the person fills in, such as the parts of a salary. */
  | { type: "table"; columns: string[]; rows: string[][] }
  | { type: "line" };

export interface DetailRow {
  label: string;
  text: string;
}

/**
 * A field that gets a value. Going out it has the receiver's name, and the text holds our details.
 * Coming in it is ours, and the text holds theirs, as in "{{position.name}}".
 */
export interface MappedField {
  name: string;
  text: string;
  /** What is done with the value on its way, such as "first_number". */
  change?: string;
  /** Words to translate, such as "FT" to "full_time". */
  values?: { from: string; to: string }[];
  /** For when there is nothing to put there. */
  otherwise?: string;
}

export type TheirValue = string | number | boolean | null | (string | number | boolean)[];

/** A field of another system's data. "skills[].name" is the name of each of the skills. */
export interface TheirField {
  path: string;
  type: "text" | "number" | "yes_no" | "date" | "list";
  example?: TheirValue;
  required?: boolean;
  options?: string[];
}

/** How the data of another system looks. */
export interface Theirs {
  fields: TheirField[];
  /** Where the records are in a file: "" is the whole file. */
  list: string;
}

export interface Paper {
  size: string;
  direction: string;
}

/** One thing that an AI agent has to say. */
export interface AgentAnswer {
  /** How texts refer to it. It never changes, so that automations keep working. */
  key: string;
  label: string;
  type: "text" | "number" | "yes_no" | "choice" | "table";
  options?: string[];
  /** Of a table. */
  columns?: string[];
  /** What the AI should know about it, such as "0 to 100". */
  hint?: string;
}

/** An email and a document have `blocks`, both kinds of mapping have `fields`, an AI agent has `instructions`. */
export interface TemplateContent {
  blocks?: Block[];
  fields?: MappedField[];
  theirs?: Theirs;
  /** Coming in: their field that tells records apart. */
  key?: string;
  /** The id of a picture at the top of an email or document. */
  logo?: string;
  /** A document of somebody's own design, as HTML. It takes the place of the blocks. */
  page?: string;
  /** The rest is only for documents. */
  header?: string;
  footer?: string;
  paper?: Paper;
  /** What an agent does. Details of the record can stand in it, as in "News about {{client.name}}". */
  instructions?: string;
  answers?: AgentAnswer[];
  /** It looks things up on the web first. */
  search_web?: true;
  /** The page on which its answers are shown, such as "whats_new" of a business partner. */
  shown_in?: string;
  /** The tab of the record's page on which its answers are. */
  section?: string;
  /** Its answer also opens in a popup when somebody asks it. */
  popup?: true;
  /** Private details that the agent may read. */
  include?: string[];
  /** Longer texts that it may read. */
  readings?: string[];
  /** What the agent does, in a sentence or two. */
  description?: string;
  /** The part of the business it helps with, such as "communications". */
  area?: string;
  /** What sort of work it does, such as "analyzer". */
  type?: string;
  /** What its owner has to be allowed for it to run. */
  permission?: string;
  /** Another AI model than the usual one. */
  model?: string;
  parameters?: Record<string, number>;
}

/** What starts an AI agent by itself. */
export interface AgentTrigger {
  event_type: string;
  /** Only for one that is about time. */
  timing?: Timing | null;
  /** Whether its owner hears about each answer. */
  tell_me: boolean;
}

/** How an agent did in the last 30 days. */
export interface AgentResults {
  done: number;
  failed: number;
  average_ms: number | null;
  last_used: string | null;
  saved_minutes: number;
  /** What that time is worth. Null until the person says what an hour costs. */
  saved_cost: number | null;
  /** What the AI cost, in dollars, and how many tasks that leaves out. */
  ai_cost: number;
  without_cost: number;
  /** What it did on each day, today last. */
  by_day: number[];
}

export interface TemplateInput {
  kind: TemplateKind;
  name: string;
  /** What it is about, such as "interview". Decides which details it can show. */
  module: string;
  /** The subject of an email, or the title of a document. */
  title: string;
  content: TemplateContent;
  /** Only of an AI agent. Null: it runs only when somebody presses Run. Left out: nothing is said about it. */
  trigger?: AgentTrigger | null;
}

export interface Template extends TemplateInput, WithAccess {
  id: string;
  updated_at: string;
  /** The names of the automations that use it. */
  used_by: string[];
  /** One that is off can't be chosen any more. */
  is_active: boolean;
  version: number;
  /** Only of an AI agent: the names of the events that start it besides its trigger, and how it did. */
  started_by?: string[];
  results?: AgentResults;
}

export interface Logo {
  id: string;
  /** The picture itself, for an <img>. */
  url: string;
}

/** An example to start from. */
export interface Starter extends TemplateInput {
  purpose: string;
  /** What starts such an AI agent, when that is something else than usual. */
  start?: Pick<AgentTrigger, "event_type" | "timing">;
}

/** One place of a template, and what filled it. Null: the record has no such detail. */
export interface FilledPlace {
  name: string;
  value: string | null;
  /** Of an answer that is a table, which `value` has as lines of text. */
  table?: { columns: string[]; rows: string[][] };
}

/** What an agent read on the web for its answer. */
export interface WebSources {
  pages: { title: string; url: string; site: string }[];
  /** A small page that the search service wants shown beside its results. */
  suggestions?: string;
}

export interface Preview {
  /** The record whose details were used. */
  record: string;
  places: FilledPlace[];
  title?: string;
  /** The finished page of an email or document. */
  html?: string;
  /** What a mapping sends. */
  body?: Record<string, unknown>;
}

/** What an AI agent says about the person's newest record. */
export interface AgentTrial {
  record: string;
  /** Exactly what it got to read. */
  data: string;
  answers: FilledPlace[];
  web?: WebSources;
  problem?: RunProblem;
}

/** What to ask a connected system for again and again. `every` is in minutes. */
export interface FetchPlan {
  connection_id: string;
  operation: string;
  values: Record<string, string>;
  every: number;
}

interface FetchCounts {
  added: number;
  updated: number;
  unchanged: number;
}

/** How data gets into a mapping: sent to an address of ours, or fetched by us. */
export interface Incoming {
  address: { url: string; is_active: boolean } | null;
  fetch:
    | (FetchPlan & {
        is_active: boolean;
        next_at: string | null;
        last: (FetchCounts & { at: string; problem: RunProblem | null }) | null;
      })
    | null;
  /** The last of what came. */
  messages: {
    id: string;
    created_at: string;
    added: number;
    updated: number;
    unchanged: number;
    problems: { record: number; label: string; text: string }[];
  }[];
}

/** One of their records, every field by its path. */
export type TheirRecord = Record<string, TheirValue>;

/** What the server found in another system's file. */
export interface TheirFile {
  kind: "example" | "schema";
  theirs: Theirs;
  /** Where records can be in the file. */
  lists: { path: string; count: number }[];
  count: number;
  /** The first of them. */
  records: TheirRecord[];
  /** The links that the server recognised. */
  fields: MappedField[];
  key: string | null;
  /** How many of their fields can't be filled by us. */
  left_out?: number;
}

/** One of our fields, filled from their record. */
export interface ImportedField {
  name: string;
  value: string | null;
  problem?: string;
  /** It can't be left empty, and it is. */
  is_missing?: boolean;
}

export interface ImportInput {
  text: string;
  /** Also replaces what somebody changed here since the last file. */
  replace_edits?: boolean;
}

export interface ImportRow {
  /** Where it is in the file, from 1. */
  row: number;
  key?: string;
  label: string;
  status: "new" | "changed" | "same" | "problem";
  problems: { label: string; text: string }[];
  /** Our fields that get another value. */
  changes: string[];
  /** Our fields that somebody changed here since, so they stay as they are. */
  kept: string[];
  /** What is used where the source had nothing, such as "Location: Remote". */
  filled_in: string[];
  record_id?: string;
}

/** What AI wrote, before a person looked at it. */
export interface WrittenTemplate {
  name: string;
  title: string;
  blocks: Block[];
}

export type FileFormat = "html" | "pdf";

const read = async <T>(request: Promise<AxiosResponse<ApiResponse<T>>>): Promise<T> => (await request).data.data;

/** Dates and times are written for where the person is. */
const URL = "/automation-templates";

export const templateService = {
  list: () => read(apiClient.get<{ templates: Template[]; starters: Starter[]; hourly_cost: number | null }>(URL)),
  /** What an hour of work costs, for what all agents save. Null takes it away. */
  saveHourlyCost: (hourly_cost: number | null) => read(apiClient.put(`${URL}/hourly-cost`, { hourly_cost })),
  create: async (input: TemplateInput) =>
    (await read(apiClient.post<{ template: Template }>(URL, { ...input, ...hereAndNow() }))).template,
  update: async (id: string, input: TemplateInput) =>
    (await read(apiClient.put<{ template: Template }>(`${URL}/${id}`, { ...input, ...hereAndNow() }))).template,
  switch: (id: string, is_active: boolean) => read(apiClient.put(`${URL}/${id}`, { is_active })),
  /** Says when an AI agent runs, and turns it on if it was off. */
  setTrigger: (id: string, trigger: AgentTrigger | null) =>
    read(apiClient.put(`${URL}/${id}`, { is_active: true, trigger, ...hereAndNow() })),
  remove: (id: string) => apiClient.delete(`${URL}/${id}`),
  listVersions: async (id: string) =>
    (await read(apiClient.get<{ versions: Version<TemplateInput>[] }>(`${URL}/${id}/versions`))).versions,

  listLogos: async () => (await read(apiClient.get<{ logos: Logo[] }>(`${URL}/logos`))).logos,
  /** Takes a JPEG as a data URL. */
  addLogo: async (data: string) => (await read(apiClient.post<{ logo: Logo }>(`${URL}/logos`, { data }))).logo,

  /** An HTML or Word file, in base64, as the page of a document. */
  readPage: async (data: string) =>
    (await read(apiClient.post<{ page: string }>(`${URL}/read-page`, { data }, 60_000))).page,
  /** Has AI write a first version. Nothing is saved. */
  suggest: (wish: { kind: "email" | "document"; module: string; wish: string; data?: string }) =>
    read(apiClient.post<WrittenTemplate>(`${URL}/suggest`, wish, AI_TIMEOUT_MS)),

  /** What someone is writing, filled with their newest record. Nothing is saved. */
  preview: (template: TemplateInput) =>
    read(apiClient.post<Preview>(`${URL}/preview`, { ...template, ...hereAndNow() })),
  previewFile: (template: TemplateInput, format: FileFormat) =>
    apiClient.file({
      method: "post",
      url: `${URL}/preview`,
      params: { format },
      data: { ...template, ...hereAndNow() },
    }),
  /** Sends an email template to the person themselves, and gives back what the server says about it. */
  sendTest: async (id: string) =>
    (await apiClient.post(`${URL}/${id}/test`, hereAndNow(), 30_000)).data.message ?? "Sent to you",

  /** Asks the AI, so only when the person presses a button. */
  tryAgent: (agent: TemplateInput) =>
    read(apiClient.post<AgentTrial>(`${URL}/preview`, { ...agent, ...hereAndNow() }, AI_TIMEOUT_MS)),

  getIncoming: (id: string) => read(apiClient.get<Incoming>(`${URL}/${id}/incoming`)),
  switchAddress: (id: string, is_active: boolean) =>
    read(apiClient.put<Incoming>(`${URL}/${id}/incoming`, { is_active })),
  replaceAddress: (id: string) => read(apiClient.post<Incoming>(`${URL}/${id}/incoming/key`)),
  saveFetch: (id: string, plan: FetchPlan & { is_active: boolean }) =>
    read(apiClient.put<Incoming>(`${URL}/${id}/fetch`, plan)),
  /** Asks the connected system now, and takes in what is new. */
  fetchNow: async (id: string) =>
    (await read(apiClient.post<{ result: FetchCounts & { problem: RunProblem | null } }>(`${URL}/${id}/fetch`))).result,

  /** The address that waits for a first message, and that message once it is there. */
  getFirst: () => read(apiClient.get<{ url: string | null; text: string | null }>(`${URL}/first-message`)),
  openFirst: () => read(apiClient.post<{ url: string; text: null }>(`${URL}/first-message`)),
  /** Lets a saved mapping go on at that address. */
  takeOverFirst: (id: string) => read(apiClient.put<Incoming>(`${URL}/${id}/incoming`, { from_first: true })),

  /** What our details say for the person's newest record. */
  sample: (module: string) =>
    read(
      apiClient.post<{ record: string; examples: Record<string, string> }>(`${URL}/sample`, {
        module,
        ...hereAndNow(),
      }),
    ),
  /** Reads a JSON file or schema of another system. `list` is where the person says the records are. */
  readFile: (input: { kind: TemplateKind; module: string; text: string; list?: string }) =>
    read(apiClient.post<TheirFile>(`${URL}/read-file`, input, 30_000)),
  /** One of their records as one of ours. Left out: the example that the mapping was made with. */
  previewImport: (template: TemplateInput, record?: TheirRecord) =>
    read(apiClient.post<{ fields: ImportedField[] }>(`${URL}/preview`, { ...template, record })),
  /** What a file would add and change. Nothing is saved. */
  checkImport: async (id: string, file: ImportInput) =>
    (await read(apiClient.post<{ rows: ImportRow[] }>(`${URL}/${id}/import-check`, file, 60_000))).rows,
  importFile: async (id: string, file: ImportInput) =>
    (await read(apiClient.post<{ rows: ImportRow[] }>(`${URL}/${id}/import`, file, 180_000))).rows,
};
