import { knownModel } from "../catalogue";
import { toJsonSchema } from "../shape";
import { AiError, type Material, type OfferedModel, type Price, type Provider } from "../types";
import { embedLikeOpenAi, readRefusal, tokensOf } from "./openaiStyle";
import { addressOf, countOf, listOf, objectOf, readingAs, request, textOf } from "./request";
import { createPages, MOST_SEARCHES } from "./webPages";

/*
 * OpenRouter passes questions on to the makers of many models, with one key for
 * all of them. From https://openrouter.ai/docs, read on 26 December 2026.
 */

const address = (path: string) => `${addressOf("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")}/${path}`;
const headers = (key: string) => ({ authorization: `Bearer ${key}` });

/** Only to those who can answer in a given shape, and who don't learn from what they are sent. */
const ROUTE = { provider: { require_parameters: true, data_collection: "deny" } };

const readSearch = readingAs(
  "no_search",
  readRefusal,
  (message, status) => [400, 404].includes(status) && /web_search|tool/i.test(message),
);
const readFile = readingAs(
  "no_files",
  readRefusal,
  (message, status) => [400, 404].includes(status) && /image|file|pdf|modalit/i.test(message),
);

/**
 * From https://openrouter.ai/docs/guides/overview/multimodal/pdfs, read on 29 December 2026.
 * For a model that can't look at a PDF, OpenRouter would send it to another company to be read.
 */
const ONLY_THE_MODEL = { plugins: [{ id: "file-parser", pdf: { engine: "native" } }] };
const contentOf = ({ text, file }: Material) => {
  if (!file) return text;
  const address = `data:${file.type};base64,${file.data}`;
  const looksAt =
    file.type === "application/pdf"
      ? { type: "file", file: { filename: "document.pdf", file_data: address } }
      : { type: "image_url", image_url: { url: address } };
  return [{ type: "text", text }, looksAt];
};

/** It gives prices for a single token, as texts. */
const perMillion = (value: unknown): number | undefined => {
  const price = Number(value);
  return value !== undefined && value !== null && Number.isFinite(price) && price >= 0 ? price * 1_000_000 : undefined;
};

const priceOf = (value: unknown): Price | undefined => {
  const { prompt, completion, input_cache_read, input_cache_write } = objectOf(value);
  const input = perMillion(prompt);
  const output = perMillion(completion);
  if (input === undefined || output === undefined) return undefined;
  return { input, output, cached: perMillion(input_cache_read) ?? input, written: perMillion(input_cache_write) };
};

const includes = (value: unknown, one: string) => Array.isArray(value) && value.includes(one);

/** A name that isn't one model: it stands for another from day to day, or lets OpenRouter choose. */
const NOT_ONE_MODEL = /^(openrouter\/|~)|latest$/;

export const openrouter: Provider = {
  key: "openrouter",
  name: "OpenRouter",
  keyPage: "https://openrouter.ai/settings/keys",
  pricePage: "https://openrouter.ai/models",
  ourKey: "OPENROUTER_API_KEY",
  keyLooksLike: /^sk-or-/,
  usual: {
    text: ["google/gemini-3.5-flash-lite", "google/gemini-3.1-flash-lite", "openai/gpt-6-luna"],
    search: ["google/gemini-embedding-001", "openai/text-embedding-3-small"],
  },

  answer: async ({ key, model, signal }, { rules, shape, ...material }, longest) => {
    const reply = await request(address("chat/completions"), {
      headers: headers(key),
      signal,
      read: material.file ? readFile : readRefusal,
      body: {
        model,
        messages: [
          { role: "system", content: rules },
          { role: "user", content: contentOf(material) },
        ],
        max_tokens: longest,
        response_format: {
          type: "json_schema",
          json_schema: { name: "answer", strict: true, schema: toJsonSchema(shape) },
        },
        ...(material.file?.type === "application/pdf" && ONLY_THE_MODEL),
        ...ROUTE,
      },
    });
    const tokens = tokensOf(reply.usage);
    const [choice] = listOf(reply.choices);
    const { content, refusal } = objectOf(choice?.message);
    // The maker of the model failed after OpenRouter had already said yes.
    if (!choice || choice.error || choice.finish_reason === "error") throw new AiError("busy", { tokens });
    if (refusal || choice.finish_reason === "content_filter") throw new AiError("refused", { tokens });
    if (choice.finish_reason === "length") throw new AiError("cut_off", { tokens });
    return { model: textOf(reply.model) || model, text: textOf(content), tokens };
  },

  // From https://openrouter.ai/docs/guides/features/server-tools/web-search, read on 28 December 2026. What it
  // charges for a search is part of the cost that it tells. This is for setting money aside.
  searchPrice: 0.01,
  lookUp: async ({ key, model, signal }, { rules, text }, longest) => {
    const reply = await request(address("chat/completions"), {
      headers: headers(key),
      signal,
      read: readSearch,
      body: {
        model,
        messages: [
          { role: "system", content: rules },
          { role: "user", content: text },
        ],
        max_tokens: longest,
        tools: [{ type: "openrouter:web_search", parameters: { max_results: 6, max_uses: MOST_SEARCHES } }],
        ...ROUTE,
      },
    });
    const { server_tool_use: does, server_tool_use_details: details } = objectOf(reply.usage);
    const used = tokensOf(reply.usage);
    const searches = countOf(objectOf(details ?? does).web_search_requests);
    const tokens = used && { ...used, searches };
    const [choice] = listOf(reply.choices);
    const { content, refusal, annotations } = objectOf(choice?.message);
    if (!choice || choice.error || choice.finish_reason === "error") throw new AiError("busy", { tokens });
    if (refusal || choice.finish_reason === "content_filter") throw new AiError("refused", { tokens });
    if (choice.finish_reason === "length") throw new AiError("cut_off", { tokens });
    const { pages, numberOf } = createPages();
    const cited = listOf(annotations).map(({ url_citation: page }) => objectOf(page));
    const numbers = new Set(cited.map(({ url, title }) => numberOf(textOf(url), textOf(title))));
    return {
      model: textOf(reply.model) || model,
      text: `${textOf(content)}${[...numbers].join("")}`,
      pages,
      tokens,
    };
  },

  embed: ({ key, model, signal }, texts) =>
    embedLikeOpenAi(address("embeddings"), headers(key), readRefusal, { model, input: texts, ...ROUTE }, signal),

  listModels: async (key, signal) => {
    const ask = (path: string) => request(address(path), { headers: headers(key), signal, read: readRefusal });
    // The lists are open to everyone, so they say nothing about the key. This does.
    await ask("key");
    const [text, search] = await Promise.all([ask("models"), ask("embeddings/models")]);
    const offered = (list: unknown, kind: OfferedModel["kind"]) =>
      listOf(list).map(({ id, name, pricing }) => ({
        name: textOf(id),
        kind,
        label: textOf(name).replace(/^[^:]+: /, "") || undefined,
        price: priceOf(pricing),
      }));
    return [
      ...offered(
        listOf(text.data).filter(({ supported_parameters: can }) => includes(can, "structured_outputs")),
        "text",
      ),
      // Not every model can give its numbers in the size that we keep, so only those that are known to.
      ...offered(search.data, "search").filter(({ name }) => knownModel(name)?.kind === "search"),
    ].filter(({ name }) => name && !NOT_ONE_MODEL.test(name));
  },
};
