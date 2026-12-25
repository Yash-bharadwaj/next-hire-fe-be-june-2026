import type { WithAccess } from "@/lib/access";
import { apiClient } from "@/lib/api";
import {
  read,
  type AutomationRunDetail,
  type EventSource,
  type Output,
  type PagePart,
  type RecordedChanges,
  type RunStatus,
  type RunStep,
  type Sample,
} from "@/services/automationService";
import type { FileFormat, Paper } from "@/services/templateService";

/** Something that happened, with what the person's automations made of it. */
export interface HappenedEvent extends WithAccess {
  id: string;
  /** Empty for a moment, until the server takes it up. */
  number: number | null;
  source: EventSource;
  module: string;
  event_type: string | null;
  event_label: string;
  record_id: string;
  record_label: string | null;
  /** Who or what brought it about. */
  cause: string;
  created_at: string;
  /** Of all its runs, the status that needs the most attention. */
  status: RunStatus | "unused";
  /** From the moment it happened until the last output was done. */
  ms: number | null;
  outputs: number;
  runs: { id: string; status: RunStatus; is_test: boolean; automation: { id: string; name: string } }[];
}

export interface HappenedEventDetail extends HappenedEvent {
  changes: RecordedChanges;
  /** The record right after it happened. */
  snapshot: Record<string, unknown>;
  runs: (HappenedEvent["runs"][number] & { event_label: string; steps: Output[] })[];
}

interface OutputRun {
  id: string;
  is_test: boolean;
  event_type: string;
  record_id: string;
  record_label: string;
  automation: { id: string; name: string; is_active: boolean };
  event: { id: string; number: number | null } | null;
}

/** An output in the lists. */
export interface OutputRow extends Output {
  run: OutputRun;
}

export interface OutputDetail extends RunStep {
  run: OutputRun & {
    event_label: string;
    /** All the data it was made from. */
    context: Record<string, unknown>;
  };
}

export type OutputStats = Record<Exclude<Output["status"], "planned">, number>;

/** An automation in a simulation, with what it would do. */
export interface SimulatedRun extends Omit<AutomationRunDetail, "automation" | "event" | "steps"> {
  automation: NonNullable<AutomationRunDetail["automation"]> & { is_active: boolean };
  steps: RunStep[];
}

export interface Simulation {
  record: { id: string; label: string };
  /** The details of the record and all it belongs to, with the changed values. */
  context: Record<string, Record<string, unknown> | undefined>;
  simulated: SimulatedRun[];
}

/** An email with the words changed before it goes out. */
export interface EditedEmail {
  title: string;
  /** The new text of each part, by its place in the email. */
  texts: Record<string, string>;
}

type Answered = Promise<{ data: { data: { output: OutputDetail } } }>;
const outputOf = async (request: Answered) => (await request).data.data.output;

export const happenedEventService = {
  get: async (id: string) =>
    (await read(apiClient.get<{ automationEvent: HappenedEventDetail }>(`/automation-events/${id}`))).automationEvent,
};

export const outputService = {
  get: (id: string) => outputOf(apiClient.get(`/automation-outputs/${id}`)),
  getStats: async () => (await read(apiClient.get<{ stats: OutputStats }>("/automation-outputs/stats"))).stats,
  /** A finished email or document, exactly as it was sent. */
  getFile: (id: string, part: PagePart, format: FileFormat, paper?: Paper) =>
    apiClient.file({ url: `/automation-outputs/${id}/document`, params: { part, format, ...paper } }),
  retry: (id: string) => outputOf(apiClient.post(`/automation-outputs/${id}/retry`)),
  /** Does what waits for its time right away. */
  runNow: (id: string) => outputOf(apiClient.post(`/automation-outputs/${id}/run-now`)),
  /** Leaves out what waits. */
  cancel: (id: string) => outputOf(apiClient.post(`/automation-outputs/${id}/cancel`)),
  /** Says yes or no to an action that was prepared. An email can be changed with the yes. */
  decide: (id: string, approve: boolean, edited?: EditedEmail) =>
    outputOf(apiClient.post(`/automation-outputs/${id}/decision`, { approve, ...edited })),
};

export const simulatorService = {
  /** The newest records of a module, or those with this text in their name. */
  findRecords: async (module: string, search: string) =>
    (
      await read(
        apiClient.get<{ records: { id: string; label: string }[] }>("/automation-simulator/records", {
          module,
          search,
        }),
      )
    ).records,
  /** What would happen. Nothing is sent or saved. */
  simulate: (event_type: string, sample: Sample) =>
    read(apiClient.post<Simulation>("/automation-simulator", { event_type, ...sample })),
};
