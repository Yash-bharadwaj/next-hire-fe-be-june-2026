import { createServer } from "node:http";
import { after } from "node:test";

/*
 * Stands in for Google, OpenAI, Anthropic and OpenRouter, each in its own words
 * as its documentation has them. A key says how the account is doing: one that
 * contains "refused", "empty" or "busy" gets the answer that such a key gets, and
 * `states` can do the same to any key from one moment to the next.
 */

const SIZE = 768;
/** Texts with the same words get numbers that are alike. */
const numbersFor = (text) => {
  const numbers = Array.from({ length: SIZE }, () => 0.01);
  for (const word of text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((one) => one.length > 2)) {
    const at = [...word].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % SIZE, 7);
    numbers[at] += 1;
  }
  return numbers;
};

/** A file as OpenAI and OpenRouter get it. */
const fromAddress = (address) => {
  const [, type, data] = /^data:([^;]+);base64,(.*)$/.exec(address);
  return { type, data };
};

const usage = { input: 1000, output: 200 };
/** A question that lets the model search the web comes back with notes and the pages that they are from. */
const FOUND = {
  first: "Acme opens an office in Köln.",
  second: "Acme hires 200 people.",
  pages: [
    { url: "https://news.example.com/acme-koeln", title: "Acme opens an office" },
    { url: "https://paper.example.org/acme-hires", title: "Acme is hiring" },
  ],
};

const google = {
  keyIn: ({ headers }) => headers["x-goog-api-key"],
  refuse: {
    refused: [
      400,
      {
        error: {
          code: 400,
          message: "API key not valid",
          status: "INVALID_ARGUMENT",
          details: [{ reason: "API_KEY_INVALID" }],
        },
      },
    ],
    empty: [
      429,
      { error: { code: 429, message: "Your prepayment credits are depleted", status: "RESOURCE_EXHAUSTED" } },
    ],
    busy: [503, { error: { code: 503, message: "overloaded", status: "UNAVAILABLE" } }],
  },
  answer: (path, question, says) => {
    if (path.endsWith("/models")) {
      const methods = ["generateContent"];
      return {
        models: [
          ...[
            "gemini-3.5-flash-lite",
            "gemini-3.1-flash-lite",
            "gemini-3.8-flash",
            "gemini-9-new",
            "gemini-3.1-flash-image",
            "gemini-flash-latest",
          ].map((name) => ({
            name: `models/${name}`,
            displayName: `Name of ${name}`,
            supportedGenerationMethods: methods,
          })),
          { name: "models/gemini-embedding-001", supportedGenerationMethods: ["embedContent"] },
          { name: "models/gemini-embedding-2", supportedGenerationMethods: ["embedContent"] },
        ],
      };
    }
    const model = path.match(/models\/([^:]+):/)[1];
    if (question.tools) {
      const { first, second, pages } = FOUND;
      const bytes = Buffer.byteLength(first);
      return {
        candidates: [
          {
            content: { parts: [{ text: "Hm", thought: true }, { text: `${first} ${second}` }] },
            finishReason: "STOP",
            groundingMetadata: {
              webSearchQueries: ["acme news", "acme hiring"],
              searchEntryPoint: { renderedContent: "<div>Search for more</div>" },
              // Google gives the site as the title.
              groundingChunks: pages.map(({ url }) => ({ web: { uri: url, title: new URL(url).hostname } })),
              groundingSupports: [
                { segment: { endIndex: bytes }, groundingChunkIndices: [0] },
                { segment: { startIndex: bytes + 1, endIndex: bytes + 1 + second.length }, groundingChunkIndices: [1] },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: usage.input, candidatesTokenCount: usage.output },
        modelVersion: model,
      };
    }
    if (path.endsWith(":batchEmbedContents")) {
      return { embeddings: question.requests.map(({ content }) => ({ values: numbersFor(content.parts[0].text) })) };
    }
    const parts = question.contents[0].parts;
    const file = parts.find(({ inlineData }) => inlineData)?.inlineData;
    const said = says({
      model,
      rules: question.systemInstruction.parts[0].text,
      text: parts.at(-1).text,
      file: file && { type: file.mimeType, data: file.data },
    });
    if (said === "refuses") return { promptFeedback: { blockReason: "SAFETY" } };
    return {
      candidates: [
        {
          content: {
            parts: [
              { text: "Let me see", thought: true },
              { text: typeof said === "string" ? said : JSON.stringify(said) },
            ],
          },
          finishReason: said === "too long" ? "MAX_TOKENS" : "STOP",
        },
      ],
      usageMetadata: { promptTokenCount: usage.input, candidatesTokenCount: usage.output - 50, thoughtsTokenCount: 50 },
      modelVersion: model,
    };
  },
};

const openAiError = (type, code) => ({ error: { type, code, message: "sk-not-to-be-logged was refused" } });
const embeddings = ({ input }) => ({
  data: input.map((text, index) => ({ index, embedding: numbersFor(text) })).reverse(),
  usage: { prompt_tokens: 40, total_tokens: 40 },
});

const openai = {
  keyIn: ({ headers }) => headers.authorization?.replace("Bearer ", ""),
  refuse: {
    refused: [401, openAiError("invalid_request_error", "invalid_api_key")],
    empty: [429, openAiError("insufficient_quota", "insufficient_quota")],
    busy: [503, openAiError("server_error", "server_is_overloaded")],
  },
  answer: (path, question, says) => {
    if (path.endsWith("/models")) {
      const names = [
        "gpt-6-luna",
        "gpt-6.1-terra",
        "gpt-6-luna-audio",
        "text-embedding-3-small",
        "sora-3",
        "gpt-5-old",
      ];
      return { data: names.map((id) => ({ id, ...(id === "gpt-5-old" && { shutdown_date: "2026-01-01" }) })) };
    }
    if (path.endsWith("/embeddings")) return embeddings(question);
    if (question.tools) {
      const cite = ({ url, title }) => [{ type: "url_citation", url, title }];
      return {
        model: question.model,
        status: "completed",
        output: [
          { type: "web_search_call", action: { type: "search", query: "acme news" } },
          { type: "web_search_call", action: { type: "open_page", url: FOUND.pages[0].url } },
          {
            type: "message",
            content: [
              { type: "output_text", text: FOUND.first, annotations: cite(FOUND.pages[0]) },
              { type: "output_text", text: FOUND.second, annotations: cite(FOUND.pages[1]) },
            ],
          },
        ],
        usage: { input_tokens: usage.input, output_tokens: usage.output },
      };
    }
    const [file, last] = typeof question.input === "string" ? [] : question.input[0].content;
    const said = says({
      model: question.model,
      rules: question.instructions,
      text: last?.text ?? question.input,
      file: file && fromAddress(file.type === "input_file" ? file.file_data : file.image_url),
    });
    const isWhole = said !== "too long";
    const part =
      said === "refuses"
        ? { type: "refusal", refusal: "I can't" }
        : { type: "output_text", text: JSON.stringify(said) };
    return {
      model: `${question.model}-2026-10-01`,
      status: isWhole ? "completed" : "incomplete",
      ...(!isWhole && { incomplete_details: { reason: "max_output_tokens" } }),
      output: [{ type: "reasoning" }, { type: "message", content: [part] }],
      usage: {
        input_tokens: usage.input,
        input_tokens_details: { cached_tokens: 400, cache_write_tokens: 100 },
        output_tokens: usage.output,
      },
    };
  },
};

const anthropicError = (type, message = "no") => ({ type: "error", error: { type, message } });
const anthropic = {
  keyIn: ({ headers }) => (headers["anthropic-version"] ? headers["x-api-key"] : undefined),
  refuse: {
    refused: [401, anthropicError("authentication_error")],
    empty: [400, anthropicError("invalid_request_error", "Your credit balance is too low")],
    busy: [529, anthropicError("overloaded_error")],
  },
  answer: (path, question, says) => {
    if (path.endsWith("/models")) {
      return { data: ["claude-haiku-5-5", "claude-opus-5-6"].map((id) => ({ id, display_name: `Name of ${id}` })) };
    }
    if (question.tools) {
      const cite = ({ url, title }) => [{ type: "web_search_result_location", url, title, cited_text: "Acme" }];
      return {
        model: question.model,
        stop_reason: "end_turn",
        content: [
          { type: "server_tool_use", name: "web_search", input: { query: "acme news" } },
          {
            type: "web_search_tool_result",
            content: FOUND.pages.map((page) => ({ type: "web_search_result", ...page })),
          },
          { type: "text", text: FOUND.first, citations: cite(FOUND.pages[0]) },
          { type: "text", text: ` ${FOUND.second}`, citations: cite(FOUND.pages[1]) },
        ],
        usage: {
          input_tokens: usage.input,
          output_tokens: usage.output,
          server_tool_use: { web_search_requests: 3 },
        },
      };
    }
    const { content } = question.messages[0];
    const [file, last] = typeof content === "string" ? [] : content;
    const said = says({
      model: question.model,
      rules: question.system,
      text: last?.text ?? content,
      file: file && { type: file.source.media_type, data: file.source.data },
    });
    return {
      model: question.model,
      stop_reason: said === "too long" ? "max_tokens" : said === "refuses" ? "refusal" : "end_turn",
      content: [
        { type: "thinking", thinking: "Hm" },
        { type: "text", text: JSON.stringify(said) },
      ],
      usage: {
        input_tokens: 500,
        cache_read_input_tokens: 400,
        cache_creation_input_tokens: 100,
        output_tokens: usage.output,
      },
    };
  },
};

const openrouter = {
  keyIn: openai.keyIn,
  refuse: {
    refused: [401, { error: { code: 401, message: "No auth credentials found" } }],
    empty: [402, { error: { code: 402, message: "Insufficient credits" } }],
    busy: [502, { error: { code: 502, message: "Provider returned error" } }],
  },
  answer: (path, question, says) => {
    if (path.endsWith("/key")) return { data: { limit: null } };
    const model = (id, can, prompt, completion) => ({
      id,
      name: `Maker: Name of ${id}`,
      supported_parameters: can,
      pricing: { prompt, completion },
    });
    if (path.endsWith("/embeddings/models")) {
      return {
        data: [model("google/gemini-embedding-001", [], "0.00000015", "0"), model("other/fixed-size", [], "0", "0")],
      };
    }
    if (path.endsWith("/models")) {
      return {
        data: [
          model("google/gemini-3.5-flash-lite", ["structured_outputs"], "0.0000003", "0.0000025"),
          model("some/open-model", ["structured_outputs"], "0.000001", "0.000002"),
          model("some/plain-model", ["temperature"], "0.000001", "0.000002"),
          model("openrouter/auto", ["structured_outputs"], "-1", "-1"),
        ],
      };
    }
    if (path.endsWith("/embeddings")) return embeddings(question);
    if (question.tools) {
      const annotations = FOUND.pages.map((page) => ({ type: "url_citation", url_citation: page }));
      return {
        model: question.model,
        choices: [{ finish_reason: "stop", message: { content: `${FOUND.first} ${FOUND.second}`, annotations } }],
        usage: {
          prompt_tokens: usage.input,
          completion_tokens: usage.output,
          cost: 0.0321,
          server_tool_use_details: { web_search_requests: 2 },
        },
      };
    }
    const [rules, content] = question.messages.map((message) => message.content);
    const [first, file] = typeof content === "string" ? [] : content;
    const said = says({
      model: question.model,
      rules,
      text: first?.text ?? content,
      file: file && fromAddress(file.type === "file" ? file.file.file_data : file.image_url.url),
    });
    return {
      model: question.model,
      choices: [{ finish_reason: said === "too long" ? "length" : "stop", message: { content: JSON.stringify(said) } }],
      usage: { prompt_tokens: usage.input, completion_tokens: usage.output, cost: 0.0123 },
    };
  },
};

const PROVIDERS = { google, openai, anthropic, openrouter };

/**
 * `says` decides what the models answer: an object, or one of the words
 * "refuses" and "too long". It can be changed between tests, and `asked` keeps
 * every question with the provider and key that it came with. `ended` names
 * models that are no longer offered, and `withoutPages` says how many searches
 * of OpenAI's come back without their pages.
 */
export const startAiStandIn = async () => {
  const standIn = { asked: [], says: () => ({}), wait: 0, states: {}, ended: [], withoutPages: 0 };
  const server = createServer((request, reply) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", async () => {
      const [, name, ...rest] = request.url.split("?")[0].split("/");
      const { keyIn, refuse, answer } = PROVIDERS[name];
      const question = body ? JSON.parse(body) : undefined;
      const key = keyIn(request) ?? "";
      const send = (status, value) =>
        reply.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
      const isList = !question;
      standIn.asked.push({ provider: name, key, path: rest.join("/"), question });
      const wanted = standIn.states[key] ?? key;
      const state = Object.keys(refuse).find((one) => wanted.includes(one));
      // A key that is only empty or busy can still tell what it could use.
      // A free key at Google answers questions, but not with a search of the web.
      if (wanted.includes("free") && question?.tools) {
        return send(429, { error: { code: 429, message: "You exceeded your quota", status: "RESOURCE_EXHAUSTED" } });
      }
      if (!key || state === "refused" || (state && !isList)) return send(...refuse[key ? state : "refused"]);
      if (standIn.wait) await new Promise((resolve) => setTimeout(resolve, standIn.wait));
      const answered = answer(`/${rest.join("/")}`, question, standIn.says);
      // Now and then a model leaves out where its notes are from.
      if (question?.tools && standIn.withoutPages > 0) {
        standIn.withoutPages -= 1;
        answered.output?.forEach((part) => part.content?.forEach((one) => delete one.annotations));
      }
      if (Array.isArray(answered.data) && isList)
        answered.data = answered.data.filter(({ id }) => !standIn.ended.includes(id));
      send(200, answered);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  after(() => server.close());
  const at = (name) => `http://127.0.0.1:${server.address().port}/${name}`;
  return Object.assign(standIn, {
    settings: {
      GEMINI_BASE_URL: at("google/models"),
      OPENAI_BASE_URL: at("openai"),
      ANTHROPIC_BASE_URL: at("anthropic"),
      OPENROUTER_BASE_URL: at("openrouter"),
    },
    /** The questions to models, without the lists and the tiny one that only tries a key. */
    questions: () =>
      standIn.asked.filter(({ question }) => question && !JSON.stringify(question).includes("Are you there?")),
    forget: () => (standIn.asked.length = 0),
  });
};
