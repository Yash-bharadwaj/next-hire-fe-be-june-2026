import { logger } from "../../utils/logger";
import { AiError, type AiProblem } from "../types";

type Json = Record<string, unknown>;

/** Finds in a refusal what its number alone doesn't tell. Each provider has its own words for that. */
export type ReadRefusal = (
  error: Json,
  status: number,
) => {
  /** Its short names for it, such as "insufficient_quota". */
  codes: string[];
  problem?: AiProblem;
  /** How long it wants us to wait. */
  waitMs?: number;
};

/**
 * The same refusals, where those that nobody knows and that sound like it mean
 * that this key or model can't do what this one question needs.
 */
export const readingAs =
  (
    problem: AiProblem,
    read: ReadRefusal,
    isMeant: (message: string, status: number, error: Json) => boolean,
  ): ReadRefusal =>
  (error, status) => {
    const known = read(error, status);
    return !known.problem && isMeant(textOf(error.message), status, error) ? { ...known, problem } : known;
  };

const BY_STATUS: Record<number, AiProblem> = {
  401: "key_refused",
  402: "no_credit",
  403: "key_refused",
  404: "no_model",
  408: "busy",
  413: "too_long",
  429: "busy",
};

const problemOf = (status: number): AiProblem => BY_STATUS[status] ?? (status >= 500 ? "busy" : "rejected");

const waitFrom = (header: string | null) => {
  const seconds = Number(header);
  return header && Number.isFinite(seconds) ? seconds * 1000 : undefined;
};

/** Tests put a stand-in at the address of a provider. */
export const addressOf = (name: string, address: string) =>
  (process.env.NODE_ENV === "test" && process.env[name]) || address;

/**
 * Asks a provider and gives back its answer. The key goes in a header, never in
 * the address, and is never sent on to where an answer points.
 */
export const request = async (
  url: string,
  {
    headers,
    body,
    signal,
    read,
  }: {
    headers: Record<string, string>;
    body?: unknown;
    signal: AbortSignal;
    read: ReadRefusal;
  },
): Promise<Json> => {
  let response: Response;
  let answer: Json;
  try {
    response = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", ...headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      redirect: "error",
      signal,
    });
    answer = ((await response.json().catch(() => null)) ?? {}) as Json;
  } catch (error) {
    if (signal.aborted) throw new AiError("busy", { timedOut: true });
    logger.warn(`AI: ${new URL(url).host} could not be reached (${error instanceof Error ? error.name : "error"})`);
    throw new AiError("unreachable");
  }
  if (response.ok) return answer;

  const error = (typeof answer.error === "object" && answer.error ? answer.error : {}) as Json;
  const { codes, waitMs, problem } = read(error, response.status);
  // Its own sentences can hold parts of a key or of a text, so only the short names are written down.
  const known = codes.filter((code) => /^[\w.-]{1,60}$/.test(code)).join(", ");
  logger.warn(`AI: ${new URL(url).host} answered ${response.status}${known && ` (${known})`}`);
  throw new AiError(problem ?? problemOf(response.status), {
    waitMs: waitFrom(response.headers.get("retry-after")) ?? waitMs,
  });
};

export const textOf = (value: unknown): string => (typeof value === "string" ? value : "");
export const countOf = (value: unknown): number => (typeof value === "number" && value > 0 ? Math.round(value) : 0);
export const listOf = (value: unknown): Json[] =>
  Array.isArray(value) ? value.filter((one): one is Json => typeof one === "object" && one !== null) : [];
export const objectOf = (value: unknown): Json => (typeof value === "object" && value !== null ? (value as Json) : {});
