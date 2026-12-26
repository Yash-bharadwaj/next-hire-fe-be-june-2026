import type { AxiosResponse } from "axios";
import { apiClient, type ApiResponse } from "@/lib/api";
import type { Operation, SignIn } from "@/services/connectionTypes";
import type { RunProblem } from "@/services/automationService";

/** Something the person connected, such as one Zapier address. */
export interface Account {
  /** Of the connection or the mapping. Empty for a service of the app. */
  id: string | null;
  name: string;
  /** The host that it sends to. */
  address: string | null;
  state: "connected" | "attention" | "untested" | "off";
  problem: RunProblem | null;
  is_paused: boolean;
  last_used: string | null;
  /** Messages in the last 30 days, without tests. */
  worked: number;
  failed: number;
  used_by: { id: string; name: string }[];
}

/** What the app can be connected to. All that the page shows comes from the server. */
export interface Integration {
  key: string;
  name: string;
  category: string;
  icon: string;
  tone: string;
  description: string;
  by: "address" | "mapping" | "account" | "link" | "server";
  steps: string[];
  /** Where the other system explains this itself. */
  guide?: string;
  /** A page there that does the first steps by itself. */
  start?: { label: string; url: string };
  /** `fixed`: the same for everyone, so nobody has to type it. */
  address?: { label: string; placeholder: string; fixed?: string };
  /** The one way in that it has. Left out: the person chooses. */
  sign_in?: { type: SignIn["type"]; username_label?: string; secret_label?: string };
  /** What a ready-made one can do. */
  operations: Operation[];
  checks_signature?: boolean;
  /** What a test does. Left out when there is none. */
  test?: string;
  accounts: Account[];
  saved_minutes: number | null;
  /** Empty until the person says what an hour costs. */
  saved_cost: number | null;
}

export interface TestResult {
  at: string;
  ms: number;
  status?: number;
  answer?: string;
  problem: RunProblem | null;
  checks: { key: string; label: string; state: "passed" | "failed" | "not_tried" }[];
  /** The message as it was sent. */
  sent?: string;
  /** Where the details of the answer are, such as "employee.id". */
  learned?: string[];
}

const read = async <T>(request: Promise<AxiosResponse<ApiResponse<T>>>): Promise<T> => (await request).data.data!;

export const integrationService = {
  list: () =>
    read(apiClient.get<{ categories: { key: string; label: string }[]; integrations: Integration[] }>("/integrations")),
  /** Sends a real message. With an event it holds the person's newest record. */
  testConnection: async (id: string, event_type?: string) =>
    (await read(apiClient.post<{ test: TestResult }>(`/automation-connections/${id}/test`, { event_type }))).test,
  /** Really does something in the connected system. */
  testOperation: async (id: string, operation: string, values: Record<string, string>) =>
    (await read(apiClient.post<{ test: TestResult }>(`/automation-connections/${id}/test`, { operation, values })))
      .test,
  /** Asks the connected system, and gives its whole answer. */
  getExample: async (id: string, operation: string, values: Record<string, string>) =>
    (await read(apiClient.post<{ text: string }>(`/automation-connections/${id}/example`, { operation, values }))).text,
  /** The details of a record that most likely go in each field. */
  suggest: async (id: string, operation: string, module: string) =>
    (
      await read(
        apiClient.post<{ values: Record<string, string> }>(`/automation-connections/${id}/suggest`, {
          operation,
          module,
        }),
      )
    ).values,
  testService: async (key: string) =>
    (await read(apiClient.post<{ test: TestResult }>(`/integrations/${key}/test`))).test,
};
