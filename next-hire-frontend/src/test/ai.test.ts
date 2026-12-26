import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { describe, expect, it } from "vitest";
import { formatTokens, limitText, modelOptions, readLimit, usageMonths } from "@/lib/ai";
import { getErrorMessage } from "@/lib/errors";
import { queryClient } from "@/lib/queryClient";
import type { AiChoice, AiModel, AiProvider } from "@/services/aiService";

const model = (id: string, more: Partial<AiModel> = {}): AiModel => ({
  id,
  label: id.split("/")[1],
  provider: id.split("/")[0] as AiModel["provider"],
  kind: "text",
  about: null,
  price: { input: 1, output: 2 },
  price_by: null,
  is_known: true,
  ...more,
});
const providers = [
  { key: "google", name: "Google Gemini" },
  { key: "openai", name: "OpenAI" },
] as AiProvider[];
const choice = (costs: AiChoice["costs"]) => ({ costs }) as AiChoice;

describe("the list of models for a use", () => {
  const costs = { "google/big": 20, "google/small": 1.5, "openai/new": 0.5, "google/free": null };

  it("starts with the cheapest that the app knows, and says what each costs", () => {
    const models = [model("google/big"), model("openai/new", { is_known: false }), model("google/small")];
    expect(modelOptions(choice(costs), models, providers, []).map(({ label }) => label)).toEqual([
      "small (Google Gemini) · $1.50",
      "big (Google Gemini) · $20",
      "new (OpenAI) · $0.50",
    ]);
  });

  it("leaves out the provider when there is only one, and models that can't be used", () => {
    const models = [model("google/small"), model("google/free", { price: null }), model("google/search")];
    expect(modelOptions(choice(costs), models, providers, []).map(({ label }) => label)).toEqual(["small · $1.50"]);
  });

  it("keeps a chosen model that is no longer offered", () => {
    const options = modelOptions(choice(costs), [model("google/small")], providers, ["openai/gone", null]);
    expect(options.at(-1)).toEqual({ value: "openai/gone", label: "gone (not available)" });
  });
});

describe("limits", () => {
  it("reads an empty box as no limit, and refuses what isn't one", () => {
    expect(readLimit(" ", true)).toBeNull();
    expect(readLimit("0", true)).toBe(0);
    expect(readLimit("12.5", false)).toBe(12.5);
    for (const text of ["12.5", "-1", "many", "Infinity"]) expect(readLimit(text, true)).toBeUndefined();
    expect([limitText(null), limitText(0), limitText(50)]).toEqual(["", "0", "50"]);
  });

  it("shortens large numbers of tokens", () => {
    expect([850, 9999, 12_400, 1_200_000].map(formatTokens)).toEqual(["850", "9,999", "12.4K", "1.2M"]);
  });

  it("offers thirteen months, also across a year", () => {
    const months = usageMonths(new Date(2027, 0, 31));
    expect(months).toHaveLength(13);
    expect(months.slice(0, 2)).toEqual([
      { value: "2027-01", label: "January 2027" },
      { value: "2026-12", label: "December 2026" },
    ]);
  });
});

describe("an answer that says no", () => {
  const refused = (status: number, data?: unknown) =>
    new AxiosError("technical", undefined, undefined, undefined, {
      status,
      data,
      statusText: "",
      headers: {},
      config: { headers: new AxiosHeaders() },
    } as AxiosResponse);
  const retry = queryClient.getDefaultOptions().queries!.retry as (failures: number, error: Error) => boolean;

  it("shows the reason of the server, whatever its status", () => {
    const message = "Your company's AI limit for this month is reached. There is room again next month.";
    for (const status of [409, 429, 503])
      expect(getErrorMessage(refused(status, { message }), "It failed")).toBe(message);
    expect(getErrorMessage(refused(502, "<html>"), "It failed")).toBe("It failed");
  });

  it("isn't asked for again, because a question to an AI costs money", () => {
    expect(retry(0, refused(503, { message: "The AI provider is too busy right now" }))).toBe(false);
    expect(retry(0, refused(502, "<html>"))).toBe(true);
    expect(retry(0, new AxiosError("Network Error"))).toBe(true);
    expect(retry(1, new AxiosError("Network Error"))).toBe(false);
  });
});
