import { setTimeout as sleep } from "node:timers/promises";
import { companyOf, todayFor } from "../services/companies";
import type { AiUsage, Company } from "../models";
import { runInBackground } from "../utils/background";
import { logger } from "../utils/logger";
import { costOf, isVersionOf, knownModel, knownPrice, mostItCosts, partsOf } from "./catalogue";
import { modelsToAsk, setupOf, type Setup } from "./choices";
import { ROOM_TO_THINK, SHORTEST_ANSWER } from "./features";
import { noteKey } from "./keys";
import { reserve } from "./limits";
import { watchLimits } from "./limitWatch";
import { tellAboutKey } from "./notices";
import { PROVIDERS } from "./providers";
import { SEARCH_SIZE } from "./providers/searchSize";
import { MOST_SEARCHES } from "./providers/webPages";
import { HOW_TO_ANSWER, readAnswer } from "./shape";
import {
  AiError,
  type AiProblem,
  type Asking,
  type FeatureKey,
  type Found,
  type OfferedModel,
  type Provider,
  type ProviderKey,
  type Question,
  type Tokens,
} from "./types";

/*
 * The only way from the app to an AI. Everything that a company decided is
 * applied here, for every use alike: which model works, with whose key, and how
 * much. No other file calls a provider, which tests/ai.test.mjs makes sure of.
 *
 * 1. `setupOf` brings together the keys, models and choices of the company of
 *    the person for whom the work is done. A company's own key that fails is
 *    never replaced by ours.
 * 2. `reserve` sets aside the most that the question can cost, and refuses when
 *    that is more than a limit leaves.
 * 3. The provider's file in providers/ asks, and `settle` replaces the estimate
 *    by what was really used.
 * 4. A model that is busy is asked once more. After that comes the backup, if
 *    the company chose one, and nothing else.
 */

/** For whom the AI works, and at what. */
export interface Work {
  /** The person who asked for it, or whose event did. */
  userId?: string;
  /** Who pays when nobody asked for it, such as for search data that is made at night. */
  company?: Company;
  feature: FeatureKey;
  /** Another model that was chosen for this one agent. */
  model?: string | null;
  /** When the answer has to be there. Several questions for one request share this moment. */
  until?: number;
  /** Hears what each question used, also when its answer was of no use. */
  onUse?: (use: AiUse) => void;
}

/** What one question used, as it is kept with the work it was for. */
export interface AiUse {
  /** "google/gemini-3.5-flash-lite" */
  model: string;
  input_tokens: number;
  output_tokens: number;
  /** In dollars. Null when the price of the model isn't known. */
  cost: number | null;
}

/** Everything together has to be done before a browser gives up. */
const LONGEST_WORK = 58_000;
export const answerBy = () => Date.now() + LONGEST_WORK;
/** How long one model gets while there is another one to ask. */
const LONGEST_TRY = 35_000;
const PAUSE = process.env.NODE_ENV === "test" ? 10 : 1500;
const LONGEST_PAUSE = 8000;

/** What another try at the same model can solve, and nothing else. */
const CAN_PASS: ReadonlySet<string> = new Set(["busy", "unreachable", "unusable"]);

/** More than any text has, whatever its language: three bytes make at least one token. */
const mostTokensIn = (...texts: string[]) =>
  Math.ceil(texts.reduce((sum, text) => sum + Buffer.byteLength(text, "utf8"), 0) / 3) + 100;

/** More than any provider counts for a page to look at: up to 4,784 for a picture, or 4,568 with the text of a PDF. */
const TOKENS_OF_A_PAGE = 5000;

/** What a try brings back: the result, the model that gave it, and what that used. */
interface Outcome<Result> {
  result: Result;
  model: string;
  tokens: Tokens | null;
}

type Try<Result> = (provider: Provider, asking: Asking) => Promise<Outcome<Result>>;

/** The most that a question can use: tokens in and out, and searches of the web. */
interface Size {
  input: number;
  output: number;
  searches?: number;
}

/** Writes down what a question really used, and gives that back. */
const settle = async (
  usage: AiUsage,
  setup: Setup,
  started: number,
  { model, tokens, error }: { model?: string; tokens?: Tokens | null; error?: AiError },
): Promise<AiUse> => {
  const { provider, name } = partsOf(usage.model);
  // Without an answer nothing is charged, unless we were the ones who stopped waiting.
  const isUnknown = !tokens && (!error || !!error.details.timedOut);
  const used = tokens ?? (isUnknown ? null : { input: 0, cached: 0, written: 0, output: 0 });
  const isOther = !!model && !isVersionOf(model, name) && !isVersionOf(name, model);
  if (isOther) logger.warn(`AI: ${usage.model} was asked, and ${model} answered`);
  const price = setup.models.get(usage.model)!.price!;
  const cost = used ? costOf(price, used, PROVIDERS[provider].searchPrice) : usage.cost;
  await usage.update({
    status: error ? "failed" : "done",
    problem: error?.problem ?? null,
    ...(used && { input_tokens: used.input, output_tokens: used.output, cost }),
    is_estimate: isUnknown || isOther,
    ms: Date.now() - started,
  });
  return {
    model: isOther ? `${provider}/${model}` : usage.model,
    input_tokens: usage.input_tokens,
    output_tokens: usage.output_tokens,
    // What another model charges is a guess, unless the app knows that one too.
    cost: isOther && !knownPrice(`${provider}/${model}`) ? null : cost,
  };
};

/** An answer in a form that nobody expected is of no use either. */
const toAiError = (error: unknown): AiError => {
  if (error instanceof AiError) return error;
  logger.error("AI: an answer could not be read", error);
  return new AiError("unusable");
};

/** Asks one model once: with its key, within the limits, and with everything written down. */
const tryModel = async <Result>(
  setup: Setup,
  { userId, feature, onUse }: Work,
  model: string,
  size: Size,
  time: number,
  attempt: Try<Result>,
): Promise<Result> => {
  const { provider: at, name } = partsOf(model);
  const key = setup.keys.get(at)!;
  const { price } = setup.models.get(model)!;
  const { company } = setup;
  const choice = setup.choices.get(feature)!;
  const watch = (wanted?: { tokens: number; cost: number }) =>
    runInBackground("watch AI limits", () => watchLimits({ company, choice, withOurKey: key.isOurs }, wanted));

  const cost = mostItCosts(price!, size.input, size.output) + (size.searches ?? 0) * PROVIDERS[at].searchPrice;
  const usage = await reserve(company, choice, {
    user_id: userId ?? null,
    feature,
    model,
    with_our_key: key.isOurs,
    input_tokens: size.input,
    output_tokens: size.output,
    cost,
  }).catch((error) => {
    if (error instanceof AiError) watch({ tokens: size.input + size.output, cost });
    throw error;
  });

  const started = Date.now();
  const send = async () => attempt(PROVIDERS[at], { key: key.read(), model: name, signal: AbortSignal.timeout(time) });
  const outcome = await send().catch(toAiError);
  if (outcome instanceof AiError) {
    const { problem, details } = outcome;
    const use = await settle(usage, setup, started, { tokens: details.tokens, error: outcome });
    watch();
    if (use.input_tokens + use.output_tokens > 0) onUse?.(use);
    if (await noteKey(key, problem)) await tellAboutKey(company, at, problem);
    details.at = { provider: at, feature, isOurs: key.isOurs };
    throw outcome;
  }
  const use = await settle(usage, setup, started, outcome);
  watch();
  onUse?.(use);
  await noteKey(key);
  return outcome.result;
};

/** Asks the chosen model, that one again if it was only busy, and then the backup. */
const ask = async <Result>(
  setup: Setup,
  work: Work,
  sizeFor: (model: string) => Size,
  attempt: Try<Result>,
): Promise<Result> => {
  const models = modelsToAsk(setup, work.feature, work.model);
  if (!Array.isArray(models)) throw new AiError(models);
  const end = work.until ?? answerBy();
  const tries = models.flatMap((model) => [model, model]);
  let first: AiError | undefined;

  for (let index = 0; index < tries.length; index++) {
    const model = tries[index];
    const left = end - Date.now();
    if (left < PAUSE) break;
    const isAlone = model === models.at(-1);
    const time = isAlone ? left : Math.min(left, LONGEST_TRY);
    try {
      return await tryModel(setup, work, model, sizeFor(model), time, attempt);
    } catch (error) {
      // A limit is what the company wants, so nothing gets around it. Anything else is a mistake of our own.
      if (!(error instanceof AiError) || error.problem === "limit") throw error;
      first ??= error;
      const { timedOut, waitMs = PAUSE } = error.details;
      const mayRepeat = CAN_PASS.has(error.problem) && !timedOut && waitMs <= LONGEST_PAUSE;
      const isRepeat = tries[index + 1] === model;
      if (isRepeat && !mayRepeat) index += 1;
      else if (isRepeat) await sleep(error.problem === "unusable" ? 0 : waitMs);
    }
  }
  // What was wrong with the model that they chose says more than what was wrong with its backup.
  throw first ?? new AiError("busy");
};

/** How many tokens an answer of this model can have, with room to think for one that does. */
const roomFor = (model: string, longest: number) => {
  const known = knownModel(model);
  return known && !known.thinks ? longest : longest + ROOM_TO_THINK;
};

/** Without the date, a model takes "until now" for the year in which it was made. */
const withDate = (rules: string, company: Company) => `${rules}\nToday is ${todayFor(company)}.`;

const setupFor = async ({ userId, company }: Work): Promise<Setup> => {
  const payer = company ?? (userId ? await companyOf(userId) : null);
  if (!payer) throw new AiError("off");
  return setupOf(payer);
};

/** An answer in the shape that was asked for. Throws an AiError when there is none. */
export const askAi = async (
  work: Work & { longest?: number },
  { rules, ...question }: Question,
): Promise<Record<string, unknown>> => {
  const setup = await setupFor(work);
  const whole = { ...question, rules: withDate(`${rules}\n${HOW_TO_ANSWER}`, setup.company) };
  const allowed = setup.choices.get(work.feature)!.longest_answer;
  const longest = Math.min(allowed, work.longest ?? allowed);
  const words = mostTokensIn(whole.rules, whole.text, JSON.stringify(whole.shape));
  const input = words + (whole.file?.pages ?? 0) * TOKENS_OF_A_PAGE;

  return ask(
    setup,
    work,
    (model) => ({ input, output: roomFor(model, longest) }),
    async (provider, asking) => {
      const room = roomFor(`${provider.key}/${asking.model}`, longest);
      const { text, model, tokens } = await provider.answer(asking, whole, room);
      const result = readAnswer(whole.shape, text);
      if (!result) throw new AiError("unusable", { tokens });
      return { result, model, tokens };
    },
  );
};

/** What the pages of a few searches add to what a model reads, at the providers that charge for it. */
const TOKENS_OF_PAGES = 40_000;
/** Notes about what was found. They are read by the next question only. */
const LONGEST_NOTES = 4000;

const NOTHING_FOUND: Omit<Found, "model" | "tokens"> = { text: "Nothing was found on the web.", pages: [] };

/**
 * What a model finds on the web, as notes with the pages that they are from.
 * Throws an AiError when it can't search. Notes without a page are of no use,
 * because nobody can check them. Gemini 3.5 Flash-Lite leaves the pages out in
 * about half of its answers (seen in December 2026), so it is asked again, like
 * a model whose answer can't be read, and then the backup.
 */
export const searchWeb = async (
  work: Work,
  { rules, text }: Pick<Question, "rules" | "text">,
): Promise<Omit<Found, "model" | "tokens">> => {
  const setup = await setupFor(work);
  const whole = { text, rules: withDate(rules, setup.company) };
  const input = mostTokensIn(whole.rules, text) + TOKENS_OF_PAGES;
  const look = () =>
    ask(
      setup,
      work,
      (model) => ({ input, output: roomFor(model, LONGEST_NOTES), searches: MOST_SEARCHES }),
      async (provider, asking) => {
        const room = roomFor(`${provider.key}/${asking.model}`, LONGEST_NOTES);
        const { model, tokens, ...found } = await provider.lookUp(asking, whole, room);
        if (!found.pages.length || !found.text.trim()) throw new AiError("unusable", { tokens });
        return { result: found, model, tokens };
      },
    ).catch((error) => {
      if (error instanceof AiError && error.problem === "unusable") return undefined;
      throw error;
    });
  return (await look()) ?? (await look()) ?? NOTHING_FOUND;
};

/** The most of a text that is compared, in bytes: every model takes that much in any script, and more says little. */
const LONGEST_TEXT = 8000;
const cut = (text: string) =>
  Buffer.from(text.trim(), "utf8")
    .subarray(0, LONGEST_TEXT)
    .toString("utf8")
    .replace(/\uFFFD+$/, "");
/** Comparing is quick, and what follows needs time as well. */
const LONGEST_COMPARE = 20_000;
/** How many texts go in one question. */
export const TEXTS_AT_ONCE = 50;

export interface Compared {
  /** Whose numbers these are. Only those of the same model can be compared. */
  model: string;
  vectors: number[][];
}

/**
 * Turns texts into numbers that say what they are about. A question ("who knows
 * React?") and what is searched can have their own.
 */
export const embedTexts = async (work: Work, texts: string[], isQuestion = false): Promise<Compared> => {
  const setup = await setupFor(work);
  const inputs = texts.map(cut);
  return ask(
    setup,
    { ...work, feature: "search_data", until: Math.min(work.until ?? Infinity, Date.now() + LONGEST_COMPARE) },
    () => ({ input: mostTokensIn(...inputs), output: 0 }),
    async (provider, asking) => {
      if (!provider.embed) throw new AiError("no_model");
      const { vectors, tokens } = await provider.embed(asking, inputs, isQuestion);
      const isWhole = vectors.length === inputs.length && vectors.every((one) => one?.length === SEARCH_SIZE);
      if (!isWhole) throw new AiError("unusable", { tokens });
      const model = `${provider.key}/${asking.model}`;
      return { result: { model, vectors }, model: asking.model, tokens };
    },
  );
};

/** How long a provider may take to tell about a key. */
const LONGEST_CHECK = 20_000;
const TINY: Question = {
  rules: "Answer yes.",
  text: "Are you there?",
  shape: { type: "object", fields: { ready: { type: "yes_no" } } },
};

/** The models that a key can use today. Asking for them costs nothing. */
export const listOffered = (provider: ProviderKey, key: string): Promise<OfferedModel[]> =>
  PROVIDERS[provider].listModels(key, AbortSignal.timeout(LONGEST_CHECK));

/**
 * Tries a key: which models it can use, and whether one of them answers. The
 * question is so short that it counts for nothing, and it works when a limit is
 * reached, or nobody could add a better key then. Throws when the key is
 * refused; an account without credit is told as a problem, because it can be
 * filled later.
 */
export const examineKey = async (
  provider: ProviderKey,
  key: string,
): Promise<{ offered: OfferedModel[]; problem?: AiProblem }> => {
  const { answer, usual } = PROVIDERS[provider];
  const offered = await listOffered(provider, key);
  const model = usual.text.find((name) => offered.some((one) => one.name === name));
  if (!model) return { offered };
  try {
    await answer({ key, model, signal: AbortSignal.timeout(LONGEST_CHECK) }, TINY, SHORTEST_ANSWER + ROOM_TO_THINK);
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    if (error.problem === "key_refused") throw error;
    if (error.problem === "no_credit") return { offered, problem: error.problem };
  }
  return { offered };
};

/** Which model a company searches with, or null when it can't. */
export const searchModelOf = async (company: Company): Promise<string | null> => {
  const models = modelsToAsk(await setupOf(company), "search_data");
  return Array.isArray(models) ? models[0] : null;
};
