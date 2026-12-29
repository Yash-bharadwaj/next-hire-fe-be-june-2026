import { toJsonSchema } from "../shape";
import { AiError, type Material, type Provider, type Tokens } from "../types";
import { addressOf, countOf, listOf, objectOf, readingAs, request, textOf, type ReadRefusal } from "./request";
import { createPages, MOST_SEARCHES } from "./webPages";

/*
 * Anthropic Claude. From https://platform.claude.com/docs, read on 26 December
 * 2026. It has no models for search data.
 */

const address = (path: string) => `${addressOf("ANTHROPIC_BASE_URL", "https://api.anthropic.com/v1")}/${path}`;
const headers = (key: string) => ({ "x-api-key": key, "anthropic-version": "2026-10-21" });

const read: ReadRefusal = (error, status) => {
  const type = textOf(error.type);
  const message = textOf(error.message);
  const isMoney = type === "billing_error" || /credit balance|usage limit|spend limit/i.test(message);
  return {
    codes: [type].filter(Boolean),
    ...(status === 400 && /too long|context window/i.test(message) && { problem: "too_long" as const }),
    ...(isMoney && { problem: "no_credit" as const }),
  };
};

/** An administrator of the account can turn the web search off. */
const readSearch = readingAs(
  "no_search",
  read,
  (message, status) => status === 400 && /web.?search|tool/i.test(message),
);
const readFile = readingAs(
  "no_files",
  read,
  (message, status) => status === 400 && /image|document|pdf/i.test(message),
);

/** From https://platform.claude.com/docs/en/build-with-claude/pdf-support, read on 29 December 2026. */
const contentOf = ({ text, file }: Material) => {
  if (!file) return text;
  const looksAt = {
    type: file.type === "application/pdf" ? "document" : "image",
    source: { type: "base64", media_type: file.type, data: file.data },
  };
  return [looksAt, { type: "text", text }];
};

const tokensOf = (value: unknown): Tokens | null => {
  if (!value) return null;
  const usage = objectOf(value);
  const cached = countOf(usage.cache_read_input_tokens);
  const written = countOf(usage.cache_creation_input_tokens);
  // Unlike the others, it leaves out of its number what it remembered or wrote down.
  return {
    input: countOf(usage.input_tokens) + cached + written,
    cached,
    written,
    output: countOf(usage.output_tokens),
    searches: countOf(objectOf(usage.server_tool_use).web_search_requests),
  };
};

export const anthropic: Provider = {
  key: "anthropic",
  name: "Anthropic Claude",
  keyPage: "https://platform.claude.com/settings/keys",
  pricePage: "https://platform.claude.com/docs/en/about-claude/pricing",
  ourKey: "ANTHROPIC_API_KEY",
  keyLooksLike: /^sk-ant-/,
  usual: { text: ["claude-haiku-5-5"], search: [] },

  answer: async ({ key, model, signal }, { rules, shape, ...material }, longest) => {
    const reply = await request(address("messages"), {
      headers: headers(key),
      signal,
      read: material.file ? readFile : read,
      body: {
        model,
        max_tokens: longest,
        system: rules,
        messages: [{ role: "user", content: contentOf(material) }],
        output_config: { format: { type: "json_schema", schema: toJsonSchema(shape) } },
      },
    });
    const tokens = tokensOf(reply.usage);
    if (reply.stop_reason === "max_tokens") throw new AiError("cut_off", { tokens });
    if (reply.stop_reason === "refusal") throw new AiError("refused", { tokens });
    // What it thought can come before what it says.
    const said = listOf(reply.content).filter(({ type }) => type === "text");
    return { model: textOf(reply.model) || model, text: textOf(said.at(-1)?.text), tokens };
  },

  // From https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool, read on 28 December 2026.
  searchPrice: 0.01,
  lookUp: async ({ key, model, signal }, { rules, text }, longest) => {
    const reply = await request(address("messages"), {
      headers: headers(key),
      signal,
      read: readSearch,
      body: {
        model,
        max_tokens: longest,
        system: rules,
        messages: [{ role: "user", content: text }],
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: MOST_SEARCHES }],
      },
    });
    const tokens = tokensOf(reply.usage);
    if (reply.stop_reason === "max_tokens") throw new AiError("cut_off", { tokens });
    if (reply.stop_reason === "refusal") throw new AiError("refused", { tokens });
    const { pages, numberOf } = createPages();
    const said = listOf(reply.content)
      .filter(({ type }) => type === "text")
      .map(({ text: words, citations }) => {
        const cited = new Set(listOf(citations).map(({ url, title }) => numberOf(textOf(url), textOf(title))));
        return `${textOf(words)}${[...cited].join("")}`;
      });
    return { model: textOf(reply.model) || model, text: said.join(""), pages, tokens };
  },

  listModels: async (key, signal) => {
    const reply = await request(address("models?limit=1000"), { headers: headers(key), signal, read });
    return listOf(reply.data)
      .filter(({ id }) => id)
      .map(({ id, display_name }) => ({ name: textOf(id), kind: "text", label: textOf(display_name) || undefined }));
  },
};
