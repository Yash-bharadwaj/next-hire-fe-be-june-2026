import type { AxiosResponse } from "axios";
import type { WithAccess } from "@/lib/access";
import { apiClient, type ApiResponse } from "@/lib/api";

export type TemplateKind = "email" | "document" | "mapping";

/** A part of an email or document. Its texts can hold details, as in "{{job.title}}". */
export type Block =
  | { type: "heading" | "text"; text: string }
  | { type: "details"; rows: DetailRow[] }
  | { type: "list"; list: string }
  | { type: "code"; text: string; label?: string }
  | { type: "line" };

export interface DetailRow {
  label: string;
  text: string;
}

/** The receiver's own name for a field, and what goes there. */
export interface MappingField {
  name: string;
  text: string;
}

export interface Paper {
  size: string;
  direction: string;
}

/** An email and a document have `blocks`, a mapping has `fields`. */
export interface TemplateContent {
  blocks?: Block[];
  fields?: MappingField[];
  /** The rest is only for documents. */
  header?: string;
  footer?: string;
  paper?: Paper;
}

export interface TemplateInput {
  kind: TemplateKind;
  name: string;
  /** What it is about, such as "interview". Decides which details it can show. */
  module: string;
  /** The subject of an email, or the title of a document. */
  title: string;
  content: TemplateContent;
}

export interface Template extends TemplateInput, WithAccess {
  id: string;
  updated_at: string;
  /** The names of the automations that use it. */
  used_by: string[];
}

/** An example to start from. */
export interface Starter extends TemplateInput {
  purpose: string;
}

/** One place of a template, and what filled it. Null: the record has no such detail. */
export interface FilledPlace {
  name: string;
  value: string | null;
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

export type FileFormat = "html" | "pdf";

const read = async <T>(request: Promise<AxiosResponse<ApiResponse<T>>>): Promise<T> => (await request).data.data;

/** Dates and times are written for where the person is. */
const hereAndNow = () => ({ time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone });

const URL = "/automation-templates";

export const templateService = {
  list: () => read(apiClient.get<{ templates: Template[]; starters: Starter[] }>(URL)),
  create: async (input: TemplateInput) => (await read(apiClient.post<{ template: Template }>(URL, input))).template,
  update: async (id: string, input: TemplateInput) =>
    (await read(apiClient.put<{ template: Template }>(`${URL}/${id}`, input))).template,
  remove: (id: string) => apiClient.delete(`${URL}/${id}`),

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
};
