import { toGoogleSchema } from "../shape";
import { AiError, type OfferedModel, type Provider, type Tokens } from "../types";
import { addressOf, countOf, listOf, objectOf, readingAs, request, textOf, type ReadRefusal } from "./request";
import { SEARCH_SIZE } from "./searchSize";
import { createPages } from "./webPages";

/*
 * Google Gemini. From https://ai.google.dev/api, read on 26 December 2026.
 */

const models = () => addressOf("GEMINI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/models");
const headers = (key: string) => ({ "x-goog-api-key": key });

const read: ReadRefusal = (error, status) => {
  const details = listOf(error.details);
  const codes = [textOf(error.status), ...details.map(({ reason }) => textOf(reason))].filter(Boolean);
  const message = textOf(error.message);
  const delay = /^([\d.]+)s$/.exec(textOf(details.find(({ retryDelay }) => retryDelay)?.retryDelay));
  // Google answers 400 to a key that it doesn't know.
  const isKey = codes.some((code) => code.startsWith("API_KEY_")) || /api key/i.test(message);
  const isBilling = status === 400 && codes.includes("FAILED_PRECONDITION");
  return {
    codes,
    ...(delay && { waitMs: Number(delay[1]) * 1000 }),
    ...(status === 400 && isKey && { problem: "key_refused" as const }),
    ...((isBilling || (status === 429 && /credits|billing cap|spend/i.test(message))) && {
      problem: "no_credit" as const,
    }),
    ...(status === 400 && /token count|too long/i.test(message) && { problem: "too_long" as const }),
  };
};

const tokensOf = (value: unknown): Tokens | null => {
  if (!value) return null;
  const usage = objectOf(value);
  return {
    input: countOf(usage.promptTokenCount),
    cached: countOf(usage.cachedContentTokenCount),
    written: 0,
    // What the model thinks is charged like what it says.
    output: countOf(usage.candidatesTokenCount) + countOf(usage.thoughtsTokenCount),
  };
};

/**
 * A free key gets a plain "too many" for every question that searches the web.
 * When there really were too many, Google says how long to wait.
 */
const readSearch = readingAs("no_search", read, (message, status, error) => {
  if (status === 400) return /search|grounding|tool/i.test(message);
  return status === 429 && !listOf(error.details).some(({ retryDelay, violations }) => retryDelay || violations);
});

const readFile = readingAs(
  "no_files",
  read,
  (message, status) => status === 400 && /image|document|pdf|mime|modalit|inline/i.test(message),
);

/** Puts the numbers of the pages behind what stands on them. Google counts places in a text in bytes. */
const withNumbers = (text: string, supports: Record<string, unknown>[], numbers: string[]): string => {
  const bytes = Buffer.from(text, "utf8");
  const marks = supports
    .map(({ segment, groundingChunkIndices: pages }) => ({
      at: Math.min(Number(objectOf(segment).endIndex) || bytes.length, bytes.length),
      mark: (Array.isArray(pages) ? pages : []).map((index) => numbers[Number(index)] ?? "").join(""),
    }))
    .sort((one, other) => one.at - other.at);
  let from = 0;
  const parts = marks.map(({ at, mark }) => {
    const part = bytes.subarray(from, at).toString("utf8");
    from = at;
    return part + mark;
  });
  return parts.join("") + bytes.subarray(from).toString("utf8");
};

const ENDED_WELL = new Set(["", "STOP", "FINISH_REASON_UNSPECIFIED"]);

/**
 * Models for pictures, sound, research and moving a computer are in the same list,
 * and so are names that stand for another model from one day to the next.
 */
const OTHER_WORK =
  /image|imagen|veo|tts|audio|live|lyria|transcribe|omni|robotics|computer-use|customtools|aqa|banana|antigravity|deep-research|-latest$/;

/** The newer model wants to be told in words what a text is for. */
const asTask = (model: string, text: string, isQuestion: boolean) => {
  if (!model.startsWith("gemini-embedding-2")) return text;
  return isQuestion ? `task: search result | query: ${text}` : `title: none | text: ${text}`;
};

export const google: Provider = {
  key: "google",
  name: "Google Gemini",
  keyPage: "https://aistudio.google.com/api-keys",
  pricePage: "https://ai.google.dev/gemini-api/docs/pricing",
  ourKey: "GEMINI_API_KEY",
  keyLooksLike: /^(AIza|AQ\.)/,
  usual: { text: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"], search: ["gemini-embedding-001"] },

  answer: async ({ key, model, signal }, { rules, text, file, shape }, longest) => {
    // From https://ai.google.dev/gemini-api/docs/document-processing, read on 29 December 2026.
    const looksAt = file ? [{ inlineData: { mimeType: file.type, data: file.data } }] : [];
    const reply = await request(`${models()}/${encodeURIComponent(model)}:generateContent`, {
      headers: headers(key),
      signal,
      read: file ? readFile : read,
      body: {
        systemInstruction: { parts: [{ text: rules }] },
        contents: [{ role: "user", parts: [...looksAt, { text }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: toGoogleSchema(shape),
          maxOutputTokens: longest,
        },
      },
    });
    const tokens = tokensOf(reply.usageMetadata);
    const [candidate] = listOf(reply.candidates);
    if (!candidate) throw new AiError(reply.promptFeedback ? "refused" : "unusable", { tokens });
    const reason = textOf(candidate.finishReason);
    if (reason === "MAX_TOKENS") throw new AiError("cut_off", { tokens });
    if (!ENDED_WELL.has(reason)) throw new AiError("refused", { tokens });
    const said = listOf(objectOf(candidate.content).parts).filter(({ thought }) => !thought);
    return {
      model: textOf(reply.modelVersion) || model,
      text: said.map((part) => textOf(part.text)).join(""),
      tokens,
    };
  },

  // From https://ai.google.dev/gemini-api/docs/google-search and its price list, read on 28 December 2026.
  searchPrice: 0.014,
  lookUp: async ({ key, model, signal }, { rules, text }, longest) => {
    const reply = await request(`${models()}/${encodeURIComponent(model)}:generateContent`, {
      headers: headers(key),
      signal,
      read: readSearch,
      body: {
        systemInstruction: { parts: [{ text: rules }] },
        contents: [{ role: "user", parts: [{ text }] }],
        tools: [{ google_search: {} }],
        generationConfig: { maxOutputTokens: longest },
      },
    });
    const [candidate] = listOf(reply.candidates);
    const about = objectOf(candidate?.groundingMetadata);
    const queries = Array.isArray(about.webSearchQueries) ? about.webSearchQueries.filter(Boolean) : [];
    const used = tokensOf(reply.usageMetadata);
    const tokens = used && { ...used, searches: queries.length };
    if (!candidate) throw new AiError(reply.promptFeedback ? "refused" : "unusable", { tokens });
    const reason = textOf(candidate.finishReason);
    if (reason === "MAX_TOKENS") throw new AiError("cut_off", { tokens });
    if (!ENDED_WELL.has(reason)) throw new AiError("refused", { tokens });

    const { pages, numberOf } = createPages();
    // Google names a page by an address of its own that leads there, and by the site as its title. Its robots.txt asks
    // programs not to follow these, so they stay as they are. They work for 30 days, as long as an answer is kept.
    const numbers = listOf(about.groundingChunks)
      .map(({ web }) => objectOf(web))
      .map(({ uri, title }) => numberOf(textOf(uri), textOf(title), textOf(title)));
    const said = listOf(objectOf(candidate.content).parts)
      .filter(({ thought }) => !thought)
      .map((part) => textOf(part.text))
      .join("");
    return {
      model: textOf(reply.modelVersion) || model,
      text: withNumbers(said, listOf(about.groundingSupports), numbers),
      pages,
      suggestions: textOf(objectOf(about.searchEntryPoint).renderedContent) || undefined,
      tokens,
    };
  },

  embed: async ({ key, model, signal }, texts, isQuestion) => {
    const reply = await request(`${models()}/${encodeURIComponent(model)}:batchEmbedContents`, {
      headers: headers(key),
      signal,
      read,
      body: {
        requests: texts.map((text) => ({
          model: `models/${model}`,
          content: { parts: [{ text: asTask(model, text, isQuestion) }] },
          outputDimensionality: SEARCH_SIZE,
        })),
      },
    });
    const vectors = listOf(reply.embeddings).map(({ values }) => values as number[]);
    return { vectors, tokens: tokensOf(reply.usageMetadata) };
  },

  listModels: async (key, signal) => {
    const offered: OfferedModel[] = [];
    let page = "";
    // Never more pages than there can be, whatever the answer says.
    for (let turn = 0; turn < 10; turn++) {
      const next = page && `&pageToken=${encodeURIComponent(page)}`;
      const reply = await request(`${models()}?pageSize=1000${next}`, { headers: headers(key), signal, read });
      for (const { name: path, displayName, supportedGenerationMethods: does } of listOf(reply.models)) {
        const name = textOf(path).replace(/^models\//, "");
        const can = (what: string) => Array.isArray(does) && does.includes(what);
        const kind = can("generateContent") ? "text" : can("embedContent") ? "search" : null;
        if (!kind || OTHER_WORK.test(name)) continue;
        offered.push({ name, kind, label: textOf(displayName) || undefined });
      }
      page = textOf(reply.nextPageToken);
      if (!page) break;
    }
    return offered;
  },
};
