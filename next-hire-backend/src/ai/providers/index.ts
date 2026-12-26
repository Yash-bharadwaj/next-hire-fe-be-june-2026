import type { Provider, ProviderKey } from "../types";
import { anthropic } from "./anthropic";
import { google } from "./google";
import { openai } from "./openai";
import { openrouter } from "./openrouter";

/** Every service whose AI can do the work. Another one is a file here and a line in this list. */
export const PROVIDERS: Record<ProviderKey, Provider> = { google, openai, anthropic, openrouter };

export const PROVIDER_KEYS = Object.keys(PROVIDERS) as ProviderKey[];

export const isProvider = (value: unknown): value is ProviderKey => PROVIDER_KEYS.some((key) => key === value);
