import assert from "node:assert/strict";
import { test } from "node:test";
import { startAiStandIn } from "./aiStandIn.mjs";
import { PASSWORD, startMailServer, startServer } from "./helpers.mjs";

/*
 * Agents that answer under "What's New" of a client: with the details of the
 * client in their instructions, after a search of the web, as a table.
 */

const ai = await startAiStandIn();
const { settings } = await startMailServer();
const server = await startServer({ ...settings, ...ai.settings });
const { call, get, newAccount, newCompany, runSql, recruiter } = server;
const put = (json) => ({ method: "PUT", json });

const NEWS = { column_1: "5 Dec 2026", column_2: "New office", column_3: "Acme opens an office in Köln." };
const LINK = "https://news.example.com/acme-koeln";
ai.says = ({ rules }) =>
  rules.startsWith("You work for a recruiter")
    ? {
        news: [
          { ...NEWS, column_4: LINK },
          { ...NEWS, column_2: "Made up", column_4: "https://made-up.example.net/1" },
          { column_1: "", column_2: "", column_3: null, column_4: "" },
        ],
      }
    : {};

const COLUMNS = ["Date", "Headline", "Summary", "Link"];
const newsAgent = (more = {}, name = "Client News") => ({
  kind: "agent",
  module: "client",
  name,
  content: {
    instructions: "Collect the news about {{client.name}} ({{client.website}}). Latest first.",
    search_web: true,
    shown_in: "whats_new",
    answers: [{ key: "news", label: "News", type: "table", columns: COLUMNS }],
    ...more,
  },
});
const save = async (token, input) => (await get(token, "/automation-templates", { json: input })).template;
const newClient = async (token, fields = {}) =>
  (
    await get(token, "/business-partners", {
      json: { name: "Acme «Ltd»", website: "https://acme.example.com", is_client: true, ...fields },
    })
  ).businessPartner;
const news = (token, client) => get(token, `/business-partners/${client.id}/reports`);
const ask = async (token, client, agent) =>
  (await get(token, `/business-partners/${client.id}/reports/${agent.id}`, { method: "POST" })).report;
const refusal = async (...request) => {
  const { status, body } = await call(...request);
  return `${status} ${body.message}`;
};
const addKey = async (token, provider, key) => {
  await get(token, `/ai/keys/${provider}`, { method: "PUT", json: { key, password: PASSWORD } });
};

test("every provider can search the web, and each search costs what it says", async () => {
  const cases = [
    ["google", "AIza-provider-test-0001", "gemini-3.5-flash-lite", (1000 * 0.3 + 200 * 2.5) / 1e6 + 2 * 0.014],
    ["openai", "sk-provider-test-000001", "gpt-6-luna", (1000 * 0.1 + 200 * 0.5) / 1e6 + 0.01],
    ["anthropic", "sk-ant-provider-test-01", "claude-haiku-5-5", (1000 * 0.1 + 200 * 0.5) / 1e6 + 3 * 0.01],
    ["openrouter", "sk-or-provider-test-001", "google/gemini-3.5-flash-lite", 0.0321],
  ];
  for (const [provider, key, model, cost] of cases) {
    const owner = await newCompany(`owner@${provider}.example.com`);
    const client = await newClient(owner.token);
    await addKey(owner.token, provider, key);
    const agent = await save(owner.token, newsAgent());
    ai.forget();
    const report = await ask(owner.token, client, agent);
    assert.equal(report.problem, null, provider);
    const [found, answered] = ai.questions();
    assert.ok(found.question.tools && !answered.question.tools, provider);
    // The details stand in the instructions, and can't pass for more of them.
    const asked = JSON.stringify(found.question);
    assert.match(asked, /news about «Acme Ltd» \(«https:\/\/acme\.example\.com»\)/, provider);

    // The second question reads the notes with the numbers of their pages.
    const notes = JSON.stringify(answered.question);
    assert.match(notes, /Acme opens an office in Köln\.[^"]*\[1\]/, provider);
    const title = provider === "google" ? "news.example.com" : "Acme opens an office";
    assert.ok(notes.includes(`[1] ${title}: ${LINK}`), provider);
    assert.deepEqual(
      report.web.pages.map(({ url, site }) => [url, site]),
      [
        [LINK, "news.example.com"],
        ["https://paper.example.org/acme-hires", "paper.example.org"],
      ],
      provider,
    );
    assert.equal(report.web.suggestions, provider === "google" ? "<div>Search for more</div>" : undefined);
    const [row] = await runSql(
      "SELECT cost FROM ai_usage WHERE model = ? AND status = 'done' ORDER BY created_at, cost DESC",
      [`${provider}/${model}`],
    );
    assert.ok(Math.abs(Number(row.cost) - cost) < 1e-6, `${provider}: ${row.cost} instead of ${cost}`);
  }
});

const owner = await newCompany("owner@agency.example.com");
await addKey(owner.token, "openai", "sk-for-the-agency-0001");
const agent = await save(owner.token, newsAgent());
const client = await newClient(owner.token);

test("the answer is a table, and a link that nobody found is left out", async () => {
  const before = await news(owner.token, client);
  assert.deepEqual(
    [before.can_use_ai, before.reports.length, before.reports[0].is_due, before.reports[0].answers],
    [true, 1, true, []],
  );
  const report = await ask(owner.token, client, agent);
  const [{ name, value, table }] = report.answers;
  assert.deepEqual([name, table.columns], ["News", COLUMNS]);
  assert.deepEqual(table.rows, [
    ["5 Dec 2026", "New office", "Acme opens an office in Köln.", LINK],
    ["5 Dec 2026", "Made up", "Acme opens an office in Köln.", ""],
  ]);
  assert.match(value, /^5 Dec 2026 \| New office \| Acme opens an office in Köln\. \| https/);
  assert.equal(report.is_due, false);
  const after = await news(owner.token, client);
  assert.deepEqual(after.reports[0].answers, report.answers);
  const { templates } = await get(owner.token, "/automation-templates");
  const { results } = templates.find(({ id }) => id === agent.id);
  assert.deepEqual([results.done, results.failed], [1, 0]);
  assert.ok(results.ai_cost > 0.01 && results.last_used);
});

test("what stands on no page isn't used, and is looked for again", async () => {
  ai.forget();
  ai.withoutPages = 3;
  const report = await ask(owner.token, client, agent);
  assert.equal(ai.questions().filter(({ question }) => question.tools).length, 4);
  assert.equal(report.web.pages.length, 2);

  // Without any page there is no news, whatever the model says.
  ai.withoutPages = 100;
  ai.forget();
  const nothing = await ask(owner.token, client, agent);
  ai.withoutPages = 0;
  assert.deepEqual([nothing.problem, nothing.web], [null, { pages: [] }]);
  assert.match(JSON.stringify(ai.questions().at(-1).question), /Nothing was found on the web/);
  assert.ok(
    nothing.answers[0].table.rows.every((row) => !row.at(-1)),
    "no link without a page",
  );
  await ask(owner.token, client, agent);
});

test("two open pages ask only once", async () => {
  ai.forget();
  ai.wait = 200;
  await Promise.all([ask(owner.token, client, agent), ask(owner.token, client, agent)]);
  ai.wait = 0;
  assert.equal(ai.questions().length, 2, "one search and one answer");
});

test("an answer is asked for again after a day, or when the agent was changed", async () => {
  const isDue = async () => (await news(owner.token, client)).reports[0].is_due;
  assert.equal(await isDue(), false);
  // As both databases write a moment.
  const yesterday = new Date(Date.now() - 25 * 3_600_000).toISOString().replace("T", " ").replace("Z", " +00:00");
  await runSql("UPDATE agent_reports SET created_at = ?", [yesterday]);
  assert.equal(await isDue(), true);
  await ask(owner.token, client, agent);
  assert.equal(await isDue(), false);
  await get(owner.token, `/automation-templates/${agent.id}`, put({ ...newsAgent(), name: "Better News" }));
  assert.equal(await isDue(), true);
  await ask(owner.token, client, agent);
});

test("a key that can't search says so, and the last answer stays", async () => {
  ai.states["sk-for-the-agency-0001"] = "free";
  const { problem, answers, is_due } = await ask(owner.token, client, agent);
  delete ai.states["sk-for-the-agency-0001"];
  // OpenAI's own way to say "too many" is not the one of a free key at Google.
  assert.equal(problem.title, "The AI provider is too busy or can't be reached");
  assert.equal(problem.advice, "Try again in a few minutes.");
  assert.deepEqual([answers.length, is_due], [1, false]);

  const free = await newCompany("owner@free.example.com");
  await addKey(free.token, "google", "AIza-free-key-for-tests-1");
  const own = await save(free.token, newsAgent());
  const other = await newClient(free.token, { name: "Beta" });
  const report = await ask(free.token, other, own);
  assert.equal(report.problem.title, "Your company's AI key can't search the web");
  assert.match(report.problem.advice, /billing turned on/);
  assert.deepEqual([report.answers, report.is_due], [[], false]);
});

test("everyone sees their own agents, for the clients that they look after", async () => {
  const colleague = await newAccount("recruiter");
  const strange = await newClient(colleague.token, { name: "Gamma" });
  // A colleague's agents are theirs, as everywhere else.
  assert.deepEqual((await news(colleague.token, strange)).reports, []);
  assert.match(
    await refusal(colleague.token, `/business-partners/${strange.id}/reports/${agent.id}`, { method: "POST" }),
    /^404 This agent is turned off, or no longer shown here/,
  );
  assert.match(await refusal(colleague.token, `/business-partners/${client.id}/reports`), /^404/);
  assert.match(await refusal(recruiter, `/business-partners/${client.id}/reports`), /^404/);

  await get(owner.token, `/automation-templates/${agent.id}`, put({ is_active: false }));
  assert.deepEqual((await news(owner.token, client)).reports, []);
  await get(owner.token, `/automation-templates/${agent.id}`, put({ is_active: true }));
  await get(owner.token, `/business-partners/${client.id}`, { method: "DELETE" });
  await get(owner.token, `/automation-templates/${agent.id}`, { method: "DELETE" });
});

test("only a detail that is there can be put in the instructions, and people aren't searched for", async () => {
  const post = (input) => refusal(owner.token, "/automation-templates", { json: input });
  const wrong = [
    [{ instructions: "News about {{Client Name}}" }, /There is no detail "Client Name" here/],
    [{ answers: [{ key: "a", label: "A", type: "table" }] }, /"A" needs 1 to 8 columns/],
    [{ answers: [{ key: "a", label: "A", type: "table", columns: Array.from("abcdefghi") }] }, /1 to 8 columns/],
  ];
  for (const [content, message] of wrong) assert.match(await post(newsAgent(content)), message);
  const about = (module, content) => post({ ...newsAgent({ instructions: "Look", ...content }), module });
  assert.match(await about("candidate", { shown_in: undefined }), /Only agents about business partners and jobs/);
  assert.match(await about("job", {}), /The answers can't be shown there/);
});

test("the ready-made agent for news can be saved as it is", async () => {
  const { starters } = await get(owner.token, "/automation-templates");
  const starter = starters.find(({ name }) => name === "Client News");
  const { purpose: _purpose, ...input } = starter;
  const saved = await save(owner.token, input);
  assert.deepEqual([saved.content.search_web, saved.content.shown_in], [true, "whats_new"]);
  const client = await newClient(owner.token, { name: "Delta", website: undefined });
  ai.forget();
  await ask(owner.token, client, saved);
  assert.match(JSON.stringify(ai.questions()[0].question), /«Delta» \(«not known»\)/);
});
