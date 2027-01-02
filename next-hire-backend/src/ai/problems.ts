import { createError, type AppError } from "../utils/appError";
import { FEATURES } from "./features";
import { PROVIDERS } from "./providers";
import type { AiError, AiProblem, LimitKey } from "./types";

interface Explanation {
  /** What happened, for whoever wanted the answer. */
  title: string;
  /** What to do about it. */
  advice: string;
  status: number;
}

const ASK_MANAGER = "Whoever manages AI Models in Settings";

/** Every way in which the AI can give no answer, in words. */
export const AI_PROBLEMS: Record<AiProblem, Explanation> = {
  off: {
    title: "AI isn't set up for your company yet",
    advice: `${ASK_MANAGER} can add an API key there.`,
    status: 409,
  },
  feature_off: {
    title: "This use of AI is turned off for your company",
    advice: `${ASK_MANAGER} can turn it on.`,
    status: 409,
  },
  no_key: {
    title: "There is no API key for the chosen AI model",
    advice: `${ASK_MANAGER} can add one, or choose another model.`,
    status: 409,
  },
  key_refused: {
    title: "The AI provider refused your company's API key",
    advice: `${ASK_MANAGER} can replace it.`,
    status: 409,
  },
  no_credit: {
    title: "Your company's account at the AI provider has no credit left",
    advice: `${ASK_MANAGER} can add credit at the provider.`,
    status: 409,
  },
  no_model: {
    title: "The chosen AI model is no longer offered",
    advice: `${ASK_MANAGER} can choose another one.`,
    status: 409,
  },
  no_price: {
    title: "The price of the chosen AI model isn't known, so it can't be kept within your limits",
    advice: `${ASK_MANAGER} can enter it, or choose another model.`,
    status: 409,
  },
  no_search: {
    title: "Your company's AI key can't search the web",
    advice: `Google allows that only with billing turned on for the key. ${ASK_MANAGER} can do that, or add a key of another provider.`,
    status: 409,
  },
  no_files: {
    title: "The chosen AI model can't read this picture or scan",
    advice: `Try a clearer one, or a PDF or Word file with text. ${ASK_MANAGER} can also choose another model.`,
    status: 409,
  },
  limit: {
    title: "The AI limit of your company is reached",
    advice: `${ASK_MANAGER} can raise it.`,
    status: 429,
  },
  busy: {
    title: "The AI provider is too busy right now",
    advice: "Try again in a few minutes.",
    status: 503,
  },
  unreachable: {
    title: "The AI provider can't be reached right now",
    advice: "Try again in a few minutes.",
    status: 503,
  },
  too_long: {
    title: "This text is too long for the chosen AI model",
    advice: "Try it with a shorter one.",
    status: 413,
  },
  refused: {
    title: "The AI model didn't want to answer this",
    advice: "Enter the details yourself, or try it with other words.",
    status: 422,
  },
  cut_off: {
    title: "The answer was longer than your company allows",
    advice: `${ASK_MANAGER} can allow longer answers.`,
    status: 422,
  },
  unusable: {
    title: "The AI model gave an answer that can't be used",
    advice: "Try again, or enter the details yourself.",
    status: 502,
  },
  rejected: {
    title: "The AI provider didn't accept the question",
    advice: `Try again. If it keeps happening, ${ASK_MANAGER.toLowerCase()} can choose another model.`,
    status: 502,
  },
};

/** What exactly is used up, and when there is room again. */
const LIMITS: Record<LimitKey, Pick<Explanation, "title" | "advice">> = (() => {
  const nextMonth = `There is room again next month. ${ASK_MANAGER} can raise the limit.`;
  const tomorrow = `There is room again tomorrow. ${ASK_MANAGER} can raise the limit.`;
  const month = { title: "Your company's AI limit for this month is reached", advice: nextMonth };
  const day = { title: "Your company's AI limit for today is reached", advice: tomorrow };
  const person = { title: "You have used as much AI as one person can today", advice: tomorrow };
  const feature = { title: "The limit for this use of AI is reached for this month", advice: nextMonth };
  return {
    month_tokens: month,
    month_cost: month,
    day_tokens: day,
    day_cost: day,
    person_tokens: person,
    person_cost: person,
    feature_tokens: feature,
    feature_cost: feature,
    our_key: {
      title: "Your company has used all the AI that The Next Hire gives it this month",
      advice: `There is room again next month. ${ASK_MANAGER} can add an API key of your own.`,
    },
  };
})();

/** Names the provider, whose key it was and what it is used for, so that nobody has to guess which key to look at. */
const nameKey = ({ title, advice, status }: Explanation, { provider, feature, isOurs }: KeyInUse): Explanation => {
  const { name } = PROVIDERS[provider];
  const named = title
    .replace("the AI provider", name)
    .replace("The AI provider", name)
    .replace("The chosen AI model", `The chosen model of ${name}`);
  const owned = isOurs
    ? named.replace(/your company's/i, (words) => `${words[0] === "Y" ? "T" : "t"}he Next Hire's`)
    : named;
  return { title: `${owned} (used for ${FEATURES[feature].label})`, advice, status };
};
type KeyInUse = NonNullable<AiError["details"]["at"]>;

export const explainAi = ({ problem, details }: Pick<AiError, "problem" | "details">): Explanation => {
  if (details.limit) return { ...AI_PROBLEMS[problem], ...LIMITS[details.limit] };
  return details.at ? nameKey(AI_PROBLEMS[problem], details.at) : AI_PROBLEMS[problem];
};

/** For a request that needed the answer: the same in one message. */
export const toAppError = (error: AiError): AppError => {
  const { title, advice, status } = explainAi(error);
  return createError(`${title}. ${advice}`, status);
};
