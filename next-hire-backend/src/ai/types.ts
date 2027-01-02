export type ProviderKey = "google" | "openai" | "anthropic" | "openrouter";

export type FeatureKey =
  | "resumes"
  | "jobs"
  | "job_search"
  | "search_data"
  | "scoring"
  | "pay"
  | "emails"
  | "interviews"
  | "templates"
  | "agents";

/** Every way in which the AI can give no answer. In words in ai/problems.ts. */
export type AiProblem =
  | "off" // the company has no key, and may not use ours
  | "feature_off"
  | "no_key" // for the provider of the chosen model
  | "key_refused"
  | "no_credit"
  | "no_model"
  | "no_price"
  | "no_search" // the key or the model can't look things up on the web
  | "no_files" // the model can't look at pictures and scans
  | "limit"
  | "busy"
  | "unreachable"
  | "too_long"
  | "refused"
  | "cut_off"
  | "unusable"
  | "rejected";

/**
 * The shape of an answer, which each provider gets in its own words. A field can
 * always be empty, because the AI must be able to say that it doesn't know.
 */
export type Shape =
  | { type: "text" | "number" | "yes_no"; about?: string }
  | { type: "choice"; options: readonly string[]; about?: string }
  | { type: "list"; of: Shape; about?: string }
  | { type: "object"; fields: Record<string, Shape>; about?: string };

export type ObjectShape = Extract<Shape, { type: "object" }>;

/** A picture or a scan that the model has to look at, because nobody can read its text without eyes. */
export interface AskedFile {
  type: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  /** In base64. */
  data: string;
  pages: number;
}

/** What a question is about, partly written by others: a text, or a file when only eyes can read it. */
export interface Material {
  text: string;
  file?: AskedFile;
}

export interface Question extends Material {
  /** What always counts. Never holds anything that someone else wrote. */
  rules: string;
  shape: ObjectShape;
}

/** What a million tokens cost, in dollars. */
export interface Price {
  input: number;
  output: number;
  /** For what the provider remembers from an earlier question. */
  cached: number;
  /** For what it writes down to remember. The same as `input` when it says nothing about that. */
  written?: number;
}

/** "text" answers questions. "search" turns a text into numbers that can be compared. */
export type ModelKind = "text" | "search";

/** A model that a provider offers, with as much as it tells about it. */
export interface OfferedModel {
  /** Without the provider in front. */
  name: string;
  kind: ModelKind;
  label?: string;
  price?: Price;
}

/** The tokens of one answer, as the provider counted them. */
export interface Tokens {
  /** All that went in, with what the provider remembered from before. */
  input: number;
  /** Of those: remembered, at a lower price. */
  cached: number;
  /** Of those: written down to be remembered, at a higher price at some. */
  written: number;
  /** All that came out, with what the model thought. */
  output: number;
  /** How often it searched the web, which costs extra each time. */
  searches?: number;
  /** What it charged, in dollars, from a provider that says so. */
  cost?: number;
}

/** A question on its way to one model. */
export interface Asking {
  key: string;
  /** Without the provider in front. */
  model: string;
  signal: AbortSignal;
}

export interface Answer {
  /** The model that answered, in the words of the provider. */
  model: string;
  text: string;
  tokens: Tokens | null;
}

/** A page on the web that something was read on. */
export interface WebPage {
  title: string;
  url: string;
  /** Whose page it is, such as "reuters.com". */
  site: string;
}

/** What a model found on the web. */
export interface Found {
  model: string;
  /** Its notes. A number such as [2] says on which page something stands: the second of `pages`. */
  text: string;
  pages: WebPage[];
  /** What the search service wants shown beside its results, as a small page. Only Google has one. */
  suggestions?: string;
  tokens: Tokens | null;
}

/** Every limit of a company, and "our_key" for what our own key may cost it. */
export type LimitKey =
  | "month_tokens"
  | "month_cost"
  | "day_tokens"
  | "day_cost"
  | "person_tokens"
  | "person_cost"
  | "feature_tokens"
  | "feature_cost"
  | "our_key";

/** An answer that can't be used still costs money, so its tokens come along. */
export class AiError extends Error {
  constructor(
    readonly problem: AiProblem,
    readonly details: {
      tokens?: Tokens | null;
      /** How long the provider wants us to wait. */
      waitMs?: number;
      /** For our own limits: which one is reached. */
      limit?: LimitKey;
      /** We stopped waiting, so nobody knows whether it was charged. */
      timedOut?: boolean;
      /** Whose key was used for what, so that a message can name it. */
      at?: { provider: ProviderKey; feature: FeatureKey; isOurs: boolean };
    } = {},
  ) {
    super(problem);
  }
}

/** One of the services whose AI can do the work. */
export interface Provider {
  key: ProviderKey;
  name: string;
  /** The page on which to make a key, and the one with its prices. */
  keyPage: string;
  pricePage: string;
  /** The setting of the server that holds the key of whoever runs the app, if they have one there. */
  ourKey: string;
  /** How its keys begin, so that one pasted in the wrong place isn't sent to someone else. */
  keyLooksLike: RegExp;
  /** What does the work until someone chooses. The first one that the key can use. */
  usual: Record<ModelKind, readonly string[]>;
  answer: (asking: Asking, question: Question, longest: number) => Promise<Answer>;
  /** Lets a model search the web, and write down what it found. It can't answer in a given shape at the same time. */
  lookUp: (asking: Asking, question: Pick<Question, "rules" | "text">, longest: number) => Promise<Found>;
  /** What one search costs, in dollars, on top of the tokens. */
  searchPrice: number;
  /** Only at those that have models for it. */
  embed?: (asking: Asking, texts: string[], isQuestion: boolean) => Promise<Embedded>;
  /** The models that this key can use. Fails when the key is refused. */
  listModels: (key: string, signal: AbortSignal) => Promise<OfferedModel[]>;
}

export interface Embedded {
  /** One for each text, in their order. */
  vectors: number[][];
  tokens: Tokens | null;
}
