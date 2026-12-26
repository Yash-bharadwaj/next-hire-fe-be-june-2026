import { toJsonSchema } from "../shape";
import { AiError, type Provider, type Tokens } from "../types";
import { addressOf, countOf, listOf, objectOf, request, textOf, type ReadRefusal } from "./request";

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

  answer: async ({ key, model, signal }, { rules, text, shape }, longest) => {
    const reply = await request(address("messages"), {
      headers: headers(key),
      signal,
      read,
      body: {
        model,
        max_tokens: longest,
        system: rules,
        messages: [{ role: "user", content: text }],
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

  listModels: async (key, signal) => {
    const reply = await request(address("models?limit=1000"), { headers: headers(key), signal, read });
    return listOf(reply.data)
      .filter(({ id }) => id)
      .map(({ id, display_name }) => ({ name: textOf(id), kind: "text", label: textOf(display_name) || undefined }));
  },
};
