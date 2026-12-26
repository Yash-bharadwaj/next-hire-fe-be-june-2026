import type { Embedded, Tokens } from "../types";
import { countOf, listOf, objectOf, request, textOf, type ReadRefusal } from "./request";
import { SEARCH_SIZE } from "./searchSize";

/*
 * What OpenAI and the services that speak its language have in common.
 */

/** Money that is gone, in the short names that OpenAI has for it. */
const NO_CREDIT = /insufficient_quota|spend_limit|usage_limit|billing/;

export const readRefusal: ReadRefusal = (error) => {
  const codes = [textOf(error.code), textOf(error.type)].filter(Boolean);
  const isAny = (pattern: RegExp) => codes.some((code) => pattern.test(code));
  return {
    codes,
    ...(isAny(NO_CREDIT) && { problem: "no_credit" as const }),
    ...(isAny(/model_not_found/) && { problem: "no_model" as const }),
    ...(isAny(/context_length|too_large/) && { problem: "too_long" as const }),
    ...(isAny(/content_policy|content_filter/) && { problem: "refused" as const }),
  };
};

/** Its two ways of asking have different names for the same numbers. */
export const tokensOf = (value: unknown): Tokens | null => {
  if (!value) return null;
  const usage = objectOf(value);
  const details = objectOf(usage.input_tokens_details ?? usage.prompt_tokens_details);
  return {
    input: countOf(usage.input_tokens ?? usage.prompt_tokens),
    cached: countOf(details.cached_tokens),
    written: countOf(details.cache_write_tokens),
    output: countOf(usage.output_tokens ?? usage.completion_tokens),
    // Only OpenRouter says what it charged.
    ...(typeof usage.cost === "number" && { cost: usage.cost }),
  };
};

export const embedLikeOpenAi = async (
  url: string,
  headers: Record<string, string>,
  read: ReadRefusal,
  body: { model: string; input: string[] } & Record<string, unknown>,
  signal: AbortSignal,
): Promise<Embedded> => {
  const reply = await request(url, { headers, signal, read, body: { ...body, dimensions: SEARCH_SIZE } });
  const vectors = listOf(reply.data)
    .sort((one, other) => Number(one.index) - Number(other.index))
    .map(({ embedding }) => embedding as number[]);
  return { vectors, tokens: tokensOf(reply.usage) };
};
