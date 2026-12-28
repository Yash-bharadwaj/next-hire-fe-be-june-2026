import type { ModelKind, Price, ProviderKey, Tokens } from "./types";

interface KnownModel {
  label: string;
  kind: ModelKind;
  /** What it is good for, in a few words. */
  about: string;
  /** The newest first where the price changes. */
  prices: (Price & { from?: string })[];
  /** Thinks before it answers, which counts as part of the answer. */
  thinks?: boolean;
  /**
   * For search: how alike two texts are that have nothing in common, and two that are nearly the same.
   * Measured for Gemini Embedding 1, and a first estimate for the others.
   */
  scale?: { floor: number; ceiling: number };
}

const LOW = "Low cost, for reading and sorting";
const MEDIUM = "More careful, for judging and writing";
const HIGH = "The most capable, for difficult work";

/**
 * The models that the app knows, by "provider/name". Another model can be used
 * as soon as someone who manages the AI enters its price.
 * Prices were read on 26 December 2026 at the `pricePage` of each provider.
 */
export const MODELS: Record<string, KnownModel> = {
  "google/gemini-3.5-flash-lite": {
    label: "Gemini 3.5 Flash-Lite",
    kind: "text",
    about: LOW,
    prices: [{ input: 0.3, cached: 0.03, output: 2.5 }],
    thinks: true,
  },
  "google/gemini-3.1-flash-lite": {
    label: "Gemini 3.1 Flash-Lite",
    kind: "text",
    about: LOW,
    prices: [{ input: 0.25, cached: 0.025, output: 1.5 }],
    thinks: true,
  },
  "google/gemini-2.5-flash-lite": {
    label: "Gemini 2.5 Flash-Lite",
    kind: "text",
    about: LOW,
    prices: [{ input: 0.1, cached: 0.01, output: 0.4 }],
  },
  "google/gemini-3.8-flash": {
    label: "Gemini 3.8 Flash",
    kind: "text",
    about: MEDIUM,
    prices: [
      { from: "2027-01-01", input: 1.5, cached: 0.15, output: 7.5 },
      { input: 0.75, cached: 0.075, output: 3.75 },
    ],
    thinks: true,
  },
  "google/gemini-3.6-flash": {
    label: "Gemini 3.6 Flash",
    kind: "text",
    about: MEDIUM,
    prices: [
      { from: "2027-01-01", input: 1.5, cached: 0.15, output: 7.5 },
      { input: 0.75, cached: 0.075, output: 3.75 },
    ],
    thinks: true,
  },
  "google/gemini-4-hydrogen": {
    label: "Gemini 4 Hydrogen",
    kind: "text",
    about: MEDIUM,
    prices: [
      { from: "2027-01-12", input: 1.5, cached: 0.075, written: 1.875, output: 7.5 },
      { input: 1.5, cached: 0.075, output: 7.5 },
    ],
    thinks: true,
  },
  "google/gemini-4-neon": {
    label: "Gemini 4 Neon",
    kind: "text",
    about: HIGH,
    prices: [
      { from: "2027-01-12", input: 3, cached: 0.15, written: 3.75, output: 15 },
      { input: 3, cached: 0.15, output: 15 },
    ],
    thinks: true,
  },
  "google/gemini-4-carbon": {
    label: "Gemini 4 Carbon",
    kind: "text",
    about: HIGH,
    prices: [
      { from: "2027-01-12", input: 4, cached: 0.2, written: 5, output: 20 },
      { input: 4, cached: 0.2, output: 20 },
    ],
    thinks: true,
  },
  "google/gemini-embedding-001": {
    label: "Gemini Embedding 1",
    kind: "search",
    about: "Finds texts with the same meaning",
    prices: [{ input: 0.15, cached: 0.15, output: 0 }],
    scale: { floor: 0.5, ceiling: 0.9 },
  },
  "google/gemini-embedding-2": {
    label: "Gemini Embedding 2",
    kind: "search",
    about: "Finds texts with the same meaning, newer",
    prices: [{ input: 0.2, cached: 0.2, output: 0 }],
    scale: { floor: 0.45, ceiling: 0.85 },
  },
  "openai/gpt-6-luna": {
    label: "GPT-6 Luna",
    kind: "text",
    about: LOW,
    prices: [{ input: 0.1, cached: 0.01, written: 0.125, output: 0.5 }],
    thinks: true,
  },
  "openai/gpt-6.1-terra": {
    label: "GPT-6.1 Terra",
    kind: "text",
    about: MEDIUM,
    prices: [{ input: 1, cached: 0.05, written: 1.25, output: 5 }],
    thinks: true,
  },
  "openai/gpt-6.2-sol": {
    label: "GPT-6.2 Sol",
    kind: "text",
    about: HIGH,
    prices: [{ input: 2, cached: 0.1, written: 2.5, output: 10 }],
    thinks: true,
  },
  "openai/gpt-6.3-astra": {
    label: "GPT-6.3 Astra",
    kind: "text",
    about: HIGH,
    prices: [{ input: 8, cached: 0.4, written: 10, output: 40 }],
    thinks: true,
  },
  "openai/text-embedding-3-small": {
    label: "Text Embedding 3 Small",
    kind: "search",
    about: "Finds texts with the same meaning, at the lowest cost",
    prices: [{ input: 0.02, cached: 0.02, output: 0 }],
    scale: { floor: 0.15, ceiling: 0.7 },
  },
  "openai/text-embedding-3-large": {
    label: "Text Embedding 3 Large",
    kind: "search",
    about: "Finds texts with the same meaning, more exactly",
    prices: [{ input: 0.13, cached: 0.13, output: 0 }],
    scale: { floor: 0.15, ceiling: 0.7 },
  },
  "anthropic/claude-haiku-5-5": {
    label: "Claude Haiku 5.5",
    kind: "text",
    about: LOW,
    prices: [{ input: 0.1, cached: 0.01, written: 0.125, output: 0.5 }],
    thinks: true,
  },
  "anthropic/claude-sonnet-5-6": {
    label: "Claude Sonnet 5.6",
    kind: "text",
    about: MEDIUM,
    prices: [{ input: 2, cached: 0.1, written: 2.5, output: 10 }],
    thinks: true,
  },
  "anthropic/claude-opus-5-6": {
    label: "Claude Opus 5.6",
    kind: "text",
    about: HIGH,
    prices: [{ input: 4, cached: 0.2, written: 5, output: 20 }],
    thinks: true,
  },
};

/** "google/gemini-3.5-flash-lite" in its two parts. */
export const partsOf = (model: string): { provider: ProviderKey; name: string } => {
  const cut = model.indexOf("/");
  return { provider: model.slice(0, cut) as ProviderKey, name: model.slice(cut + 1) };
};

/** Whether a name is the other one with a date or a number behind it, as in "gpt-6-luna-2026-10-01". */
export const isVersionOf = (name: string, known: string) =>
  name === known || (name.startsWith(known) && /^-\d[\d-]*$/.test(name.slice(known.length)));

/** OpenRouter passes a question on to the maker of a model, whose name it keeps: "openrouter/openai/gpt-6-luna". */
export const atItsMaker = (model: string) => model.replace(/^openrouter\//, "");

/** What the app knows of a model, also when it is a dated version of one that it knows. */
export const knownModel = (model: string): KnownModel | undefined => {
  const name = atItsMaker(model);
  return MODELS[name] ?? MODELS[Object.keys(MODELS).find((known) => isVersionOf(name, known)) ?? ""];
};

export const knownPrice = (model: string, now = new Date()): Price | undefined =>
  knownModel(model)?.prices.find(({ from }) => !from || now >= new Date(from));

export const costOf = (
  price: Price,
  { input, cached, written, output, searches = 0, cost }: Tokens,
  searchPrice = 0,
): number => {
  if (cost !== undefined) return cost;
  const plain = Math.max(0, input - cached - written);
  const read = plain * price.input + cached * price.cached + written * (price.written ?? price.input);
  return (read + output * price.output) / 1_000_000 + searches * searchPrice;
};

/** The dearest way in which this many tokens can be charged, for setting money aside before a question. */
export const mostItCosts = (price: Price, input: number, output: number): number =>
  (input * Math.max(price.input, price.written ?? 0) + output * price.output) / 1_000_000;
