import { AI_TIMEOUT_MS, apiClient } from "@/lib/api";
import { myTimeZone } from "@/lib/here";
import { read } from "@/services/automationService";

export type AiProviderKey = "google" | "openai" | "anthropic" | "openrouter";

export interface AiProblem {
  code: string;
  title: string;
  advice: string;
}

interface NamedModel {
  /** With its provider in front: "openai/gpt-6-luna". */
  id: string;
  label: string;
}

/** One use of AI in the app, such as reading resumes. */
export interface AiFeature {
  key: string;
  label: string;
  description: string;
  kind: "text" | "search";
  is_on: boolean;
  model: (NamedModel & { provider: AiProviderKey }) | null;
  /** Why it doesn't work right now. */
  problem: AiProblem | null;
}

/** What a million tokens cost, in dollars. */
export interface AiPrice {
  input: number;
  output: number;
}

export interface AiModel extends NamedModel {
  provider: AiProviderKey;
  kind: AiFeature["kind"];
  about: string | null;
  price: AiPrice | null;
  /** The person who entered the price, when neither the app nor the provider tells it. */
  price_by: string | null;
  is_known: boolean;
}

export interface AiProvider {
  key: AiProviderKey;
  name: string;
  key_page: string;
  price_page: string;
  can_search: boolean;
  /** Whose key is used: the company's own, that of The Next Hire, or none. */
  source: "own" | "ours" | null;
  /** The last characters of the key. The rest never leaves the server. */
  hint: string | null;
  problem: AiProblem | null;
  checked_at: string | null;
  added_by: string | null;
  added_at: string | null;
  models: number;
}

/** What only a manager sees of a use of AI, and can change. */
export interface AiChoice {
  key: string;
  backup: NamedModel | null;
  may_have_backup: boolean;
  /** Whether it has another model or backup than the default. */
  is_exception: boolean;
  longest_answer: number;
  month_tokens: number | null;
  month_cost: number | null;
  /** Whether one of these two limits has stopped someone. */
  is_reached: boolean;
  others: string[];
  used: { tokens: number; cost: number };
  /** What is counted, such as "resumes". */
  unit: string;
  /** By model: what a thousand of those cost. */
  costs: Record<string, number | null>;
}

/** An empty limit is none. */
export interface AiLimits {
  month_tokens: number | null;
  month_cost: number | null;
  day_tokens: number | null;
  day_cost: number | null;
  person_tokens: number | null;
  person_cost: number | null;
}

export interface AiManagement {
  providers: AiProvider[];
  models: AiModel[];
  choices: AiChoice[];
  /** What does all the work with texts that has no model of its own. Null while no key can. */
  defaults: { model: string; backup: string | null } | null;
  /** What the app would choose with the keys that there are. */
  suggested: { model: string | null; backup: string | null; search_model: string | null };
  limits: AiLimits;
  /** Those that have stopped someone. */
  reached: (keyof AiLimits)[];
  time_zone: string;
  used: AiLimits & { our_key: number };
  /** What the key of The Next Hire may cost this company in a month. */
  our_key_limit: number | null;
  is_our_key_used_up: boolean;
  longest_answer: { least: number; most: number };
  search_data: { ready: number; total: number } | null;
}

export interface AiSetup {
  company: { name: string; is_host: boolean };
  providers: { key: AiProviderKey; name: string; is_working: boolean }[];
  features: AiFeature[];
  /** What the person used themselves today. */
  mine: { tokens: number; cost: number; tokens_limit: number | null; cost_limit: number | null };
  /** Only for whoever manages the AI of the company. */
  manage: AiManagement | null;
}

export interface AiChoiceInput {
  is_on: boolean;
  model: string;
  backup: string | null;
  longest_answer: number;
  month_tokens: number | null;
  month_cost: number | null;
  others: string[];
}

export interface AiDefaultsInput {
  model: string;
  backup: string | null;
  /** The uses that have a model of their own. All others get the default. */
  exceptions: Record<string, string>;
  /** For finding matching candidates. Null: it stays as it is. */
  search_model: string | null;
}

export interface AiSum {
  key: string | null;
  questions: number;
  failed: number;
  tokens: number;
  cost: number;
}

export interface AiUsage {
  /** "2026-12" */
  month: string;
  total: Omit<AiSum, "key">;
  features: (AiSum & { name: string })[];
  models: (AiSum & { name: string })[];
  people: (AiSum & { name: string })[];
  days: AiSum[];
}

export interface AiChange {
  id: string;
  actor_name: string;
  text: string;
  created_at: string;
}

/** How a model did a made-up piece of work. */
export interface AiExample {
  label: string;
  question: string;
  lines: { label: string; value: string }[];
  model: string | null;
  tokens: number | null;
  cost: number | null;
  ms: number;
}

export const aiService = {
  get: async () => (await read(apiClient.get<{ ai: AiSetup }>("/ai"))).ai,
  getUsage: async (month?: string) => (await read(apiClient.get<{ usage: AiUsage }>("/ai/usage", { month }))).usage,
  listChanges: async () => (await read(apiClient.get<{ changes: AiChange[] }>("/ai/changes"))).changes,

  saveKey: (provider: AiProviderKey, key: string, password: string) =>
    apiClient.put(`/ai/keys/${provider}`, { key, password, time_zone: myTimeZone() }, AI_TIMEOUT_MS),
  removeKey: (provider: AiProviderKey, password: string) => apiClient.delete(`/ai/keys/${provider}`, { password }),
  /** Tries the key, and loads what the provider offers today. */
  loadModels: (provider: AiProviderKey) =>
    read(
      apiClient.post<{ problem: AiProblem | null; count: number }>(`/ai/keys/${provider}/models`, {}, AI_TIMEOUT_MS),
    ),
  savePrice: (model: string, price: AiPrice) => apiClient.put("/ai/prices", { model, ...price }),
  saveChoice: (feature: string, choice: AiChoiceInput) => apiClient.put(`/ai/features/${feature}`, choice),
  saveDefaults: (defaults: AiDefaultsInput) => apiClient.put("/ai/defaults", defaults),
  tryFeature: async (feature: string) =>
    (await read(apiClient.post<{ example: AiExample }>(`/ai/features/${feature}/try`, {}, AI_TIMEOUT_MS))).example,
  saveLimits: (limits: AiLimits, time_zone: string) => apiClient.put("/ai/limits", { ...limits, time_zone }),
};
