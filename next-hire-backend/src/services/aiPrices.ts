/** What Google charges for a million tokens, in dollars. */
interface Price {
  input: number;
  output: number;
}

/**
 * The paid prices of the models that the app can meet, with the newest first
 * where they change. A model that isn't here costs an unknown amount, so add it.
 * From https://ai.google.dev/gemini-api/docs/pricing, read on 25 December 2026.
 */
const PRICES: Record<string, (Price & { from?: string })[]> = {
  "gemini-3.5-flash-lite": [{ input: 0.3, output: 2.5 }],
  "gemini-3.1-flash-lite": [{ input: 0.25, output: 1.5 }],
  "gemini-2.5-flash-lite": [{ input: 0.1, output: 0.4 }],
  "gemini-3.8-flash": [
    { from: "2027-01-01", input: 1.5, output: 7.5 },
    { input: 0.75, output: 3.75 },
  ],
  "gemini-3.6-flash": [
    { from: "2027-01-01", input: 1.5, output: 7.5 },
    { input: 0.75, output: 3.75 },
  ],
};

/** A tenth is charged for what Google remembers from an earlier question. */
const REMEMBERED = 0.1;

/** What Google says about the tokens of one answer. */
export interface GeminiUsage {
  promptTokenCount?: number;
  cachedContentTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
}

export interface AiUse {
  model: string;
  input_tokens: number;
  output_tokens: number;
  /** In dollars. Null when the price of the model isn't known. */
  cost: number | null;
}

/** "gemini-3.5-flash-lite-001" is a version of "gemini-3.5-flash-lite". */
const priceOf = (model: string, now: Date): Price | undefined => {
  const name = Object.keys(PRICES).find((known) => model === known || /^-\d+$/.test(model.replace(known, "")));
  return name ? PRICES[name].find(({ from }) => !from || now >= new Date(from)) : undefined;
};

export const useOf = (model: string, usage: GeminiUsage | undefined, now = new Date()): AiUse => {
  const { promptTokenCount: input = 0, cachedContentTokenCount: remembered = 0 } = usage ?? {};
  // What the model thinks is charged like what it says.
  const output = (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
  // Without the numbers from Google the cost is unknown, not zero.
  const price = usage && priceOf(model, now);
  return {
    model,
    input_tokens: input,
    output_tokens: output,
    cost: price
      ? ((input - remembered + remembered * REMEMBERED) * price.input + output * price.output) / 1_000_000
      : null,
  };
};
