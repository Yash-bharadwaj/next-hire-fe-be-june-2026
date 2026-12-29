import { knownModel } from "../catalogue";
import { toJsonSchema } from "../shape";
import { AiError, type Material, type OfferedModel, type Provider } from "../types";
import { embedLikeOpenAi, readRefusal, tokensOf } from "./openaiStyle";
import { addressOf, listOf, objectOf, readingAs, request, textOf } from "./request";
import { createPages, MOST_SEARCHES } from "./webPages";

/*
 * OpenAI. From https://developers.openai.com/api, read on 26 December 2026.
 */

const address = (path: string) => `${addressOf("OPENAI_BASE_URL", "https://api.openai.com/v1")}/${path}`;
const headers = (key: string) => ({ authorization: `Bearer ${key}` });

/** The list has everything OpenAI makes, without saying what each can do. */
const ANSWERS_TEXT = /^(gpt-|o\d)/;
const OTHER_WORK = /audio|realtime|image|tts|transcribe|instruct|search|moderation|live|codex|-latest$/;
const readSearch = readingAs(
  "no_search",
  readRefusal,
  (message, status, { param }) => status === 400 && /web_search|tool/i.test(`${textOf(param)} ${message}`),
);
const readFile = readingAs(
  "no_files",
  readRefusal,
  (message, status) => status === 400 && /image|file|pdf/i.test(message),
);

/** From https://developers.openai.com/api/docs/guides/file-inputs, read on 29 December 2026. */
const inputOf = ({ text, file }: Material) => {
  if (!file) return text;
  const address = `data:${file.type};base64,${file.data}`;
  const looksAt =
    file.type === "application/pdf"
      ? { type: "input_file", filename: "document.pdf", file_data: address }
      : { type: "input_image", image_url: address, detail: "high" };
  return [{ role: "user", content: [looksAt, { type: "input_text", text }] }];
};

const COMPARES_TEXT = /^text-embedding-3/;

export const openai: Provider = {
  key: "openai",
  name: "OpenAI",
  keyPage: "https://platform.openai.com/api-keys",
  pricePage: "https://developers.openai.com/api/docs/pricing",
  ourKey: "OPENAI_API_KEY",
  keyLooksLike: /^sk-(?!ant-|or-)/,
  usual: { text: ["gpt-6-luna"], search: ["text-embedding-3-small"] },

  answer: async ({ key, model, signal }, { rules, shape, ...material }, longest) => {
    const reply = await request(address("responses"), {
      headers: headers(key),
      signal,
      read: material.file ? readFile : readRefusal,
      body: {
        model,
        instructions: rules,
        input: inputOf(material),
        max_output_tokens: longest,
        // Nothing we send stays there to be read again later.
        store: false,
        ...(knownModel(`openai/${model}`)?.thinks && { reasoning: { effort: "low" } }),
        text: { format: { type: "json_schema", name: "answer", schema: toJsonSchema(shape), strict: true } },
      },
    });
    const tokens = tokensOf(reply.usage);
    const parts = listOf(reply.output)
      .filter(({ type }) => type === "message")
      .flatMap(({ content }) => listOf(content));
    if (parts.some(({ type }) => type === "refusal")) throw new AiError("refused", { tokens });
    if (reply.status === "incomplete") {
      const { reason } = objectOf(reply.incomplete_details);
      throw new AiError(reason === "content_filter" ? "refused" : "cut_off", { tokens });
    }
    if (reply.status === "failed") throw new AiError("busy", { tokens });
    const said = parts.filter(({ type }) => type === "output_text").map((part) => textOf(part.text));
    return { model: textOf(reply.model) || model, text: said.join(""), tokens };
  },

  // From https://developers.openai.com/api/docs/guides/tools-web-search, read on 28 December 2026.
  searchPrice: 0.01,
  lookUp: async ({ key, model, signal }, { rules, text }, longest) => {
    const reply = await request(address("responses"), {
      headers: headers(key),
      signal,
      read: readSearch,
      body: {
        model,
        instructions: rules,
        input: text,
        max_output_tokens: longest,
        store: false,
        ...(knownModel(`openai/${model}`)?.thinks && { reasoning: { effort: "low" } }),
        tools: [{ type: "web_search", search_context_size: "low" }],
        max_tool_calls: MOST_SEARCHES,
      },
    });
    const output = listOf(reply.output);
    const used = tokensOf(reply.usage);
    const searches = output.filter(
      ({ type, action }) => type === "web_search_call" && objectOf(action).type === "search",
    );
    const tokens = used && { ...used, searches: searches.length };
    if (reply.status === "failed") throw new AiError("busy", { tokens });
    if (reply.status === "incomplete") throw new AiError("cut_off", { tokens });
    const parts = output.filter(({ type }) => type === "message").flatMap(({ content }) => listOf(content));
    if (parts.some(({ type }) => type === "refusal")) throw new AiError("refused", { tokens });
    const { pages, numberOf } = createPages();
    const said = parts.map(({ text: words, annotations }) => {
      const cited = listOf(annotations).filter(({ type }) => type === "url_citation");
      return `${textOf(words)}${cited.map(({ url, title }) => numberOf(textOf(url), textOf(title))).join("")}`;
    });
    return { model: textOf(reply.model) || model, text: said.join("\n"), pages, tokens };
  },

  embed: ({ key, model, signal }, texts) =>
    embedLikeOpenAi(address("embeddings"), headers(key), readRefusal, { model, input: texts }, signal),

  listModels: async (key, signal) => {
    const reply = await request(address("models"), { headers: headers(key), signal, read: readRefusal });
    const today = new Date().toISOString().slice(0, 10);
    return listOf(reply.data)
      .filter(({ shutdown_date: end }) => !(typeof end === "string" && end.slice(0, 10) <= today))
      .flatMap(({ id }): OfferedModel[] => {
        const name = textOf(id);
        if (COMPARES_TEXT.test(name)) return [{ name, kind: "search" }];
        return ANSWERS_TEXT.test(name) && !OTHER_WORK.test(name) ? [{ name, kind: "text" }] : [];
      });
  },
};
