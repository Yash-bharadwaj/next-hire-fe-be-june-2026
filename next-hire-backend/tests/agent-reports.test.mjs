import assert from "node:assert/strict";
import { test } from "node:test";
import { startAiStandIn } from "./aiStandIn.mjs";
import { PASSWORD, startMailServer, startServer } from "./helpers.mjs";

/*
 * Agents that answer on the page of a record. First those under "What's New" of
 * a client: with the details of the client in their instructions, after a search
 * of the web, as a table. Then those that work when somebody presses Run.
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
const news = (token, client) => get(token, `/agent-reports/client/${client.id}`);
const ask = async (token, client, agent) =>
  (await get(token, `/agent-reports/client/${client.id}/${agent.id}`, { method: "POST" })).report;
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
  await runSql("UPDATE record_reports SET created_at = ?", [yesterday]);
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
    await refusal(colleague.token, `/agent-reports/client/${strange.id}/${agent.id}`, { method: "POST" }),
    /^404 This agent is turned off, or no longer shown here/,
  );
  assert.match(await refusal(colleague.token, `/agent-reports/client/${client.id}`), /^404/);
  assert.match(await refusal(recruiter, `/agent-reports/client/${client.id}`), /^404/);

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

test("an agent that is turned on stands on every record of its kind, and works when it is asked to", async () => {
  const boss = await newCompany("owner@pages.example.com");
  await addKey(boss.token, "openai", "sk-for-pages-of-records-1");
  const { starters } = await get(boss.token, "/automation-templates");
  const turnOn = async (name) => {
    const { purpose: _purpose, ...input } = starters.find((one) => one.name === name);
    return save(boss.token, input);
  };
  const job = await get(boss.token, "/recruiter/jobs", {
    json: {
      title: "Java Developer",
      description: "Build the payments of a bank",
      company_name: "Lakeside",
      location: "Pune",
      job_type: "full_time",
      status: "active",
    },
  });
  const { candidate } = await get(boss.token, "/candidate-search", {
    json: { email: "ana@pages.example.com", first_name: "Ana", last_name: "Rao", skills: ["Java"] },
  });
  const pages = (module, id, token = boss.token) => get(token, `/agent-reports/${module}/${id}`);
  const press = (module, id, { id: agentId }, token = boss.token) =>
    call(token, `/agent-reports/${module}/${id}/${agentId}`, { method: "POST" });

  assert.deepEqual((await pages("job", job.id)).reports, [], "nothing until one is turned on");
  const writer = await turnOn("Job Description Generator");
  const parser = await turnOn("Resume Parser");
  const [onJob] = (await pages("job", job.id)).reports;
  assert.deepEqual([onJob.agent.name, onJob.agent.shown_in], ["Job Description Generator", null]);
  assert.match(onJob.agent.description, /job description/);
  assert.deepEqual([onJob.is_due, onJob.answers, onJob.answered_at], [false, [], null], "it never works by itself");
  assert.deepEqual(
    (await pages("candidate", candidate.id)).reports.map(({ agent }) => agent.id),
    [parser.id],
  );

  // It reads the job itself, and its answer stays there.
  ai.says = () => ({ headline: "Join Lakeside", job_description: "You build the payments." });
  ai.forget();
  const { body } = await press("job", job.id, writer);
  assert.match(JSON.stringify(ai.questions()[0].question), /Build the payments of a bank/);
  assert.deepEqual(
    body.data.report.answers.map(({ name, value }) => [name, value]),
    [
      ["Headline", "Join Lakeside"],
      ["Job Description", "You build the payments."],
    ],
  );
  const [again] = (await pages("job", job.id)).reports;
  assert.deepEqual([again.answers, again.is_due], [body.data.report.answers, false]);

  // An agent for candidates has nothing to do with a job, and a record of others isn't there.
  assert.equal((await press("job", job.id, parser)).status, 404);
  assert.match(await refusal(owner.token, `/agent-reports/job/${job.id}`), /^404 Job not found/);
  assert.equal((await press("job", job.id, writer, owner.token)).status, 404);
  for (const wrong of [`planet/${job.id}`, "job/1"]) {
    assert.match(await refusal(boss.token, `/agent-reports/${wrong}`), /^404 /);
  }

  // What was said about a candidate goes with the candidate, and an agent that is off shows nothing.
  await press("candidate", candidate.id, parser);
  const kept = () => runSql("SELECT id FROM record_reports WHERE record_id = ?", [candidate.id]);
  assert.equal((await kept()).length, 1);
  await get(boss.token, `/candidate-search/${candidate.id}`, { method: "DELETE" });
  assert.equal((await kept()).length, 0);
  await get(boss.token, `/automation-templates/${writer.id}`, put({ is_active: false }));
  assert.deepEqual((await pages("job", job.id)).reports, []);
});

test("an agent only works for someone who may do what it needs", async () => {
  const interviewer = await newAccount("recruiter");
  const job = await get(recruiter, "/recruiter/jobs", {
    json: { title: "A", description: "B", company_name: "C", location: "D", job_type: "contract", status: "active" },
  });
  const { candidate } = await get(recruiter, "/candidate-search", {
    json: { email: "ina@needs.example.com", first_name: "Ina" },
  });
  const { added } = await get(recruiter, `/recruiter/jobs/${job.id}/source-candidates`, {
    json: { candidate_ids: [candidate.id] },
  });
  const scheduled_at = new Date(Date.now() + 86_400_000).toISOString();
  const { interview } = await get(recruiter, "/interviews", {
    json: { submission_id: added[0].id, scheduled_at, interviewer_id: interviewer.user.id },
  });
  // They see the interview that they hold, but the job isn't theirs to change.
  const content = { instructions: "Look", answers: [{ key: "a", label: "A", type: "text" }], permission: "jobs.edit" };
  const editor = await save(interviewer.token, { kind: "agent", module: "interview", name: "Editor", content });
  const { report } = await get(interviewer.token, `/agent-reports/interview/${interview.id}/${editor.id}`, {
    method: "POST",
  });
  assert.match(`${report.problem.title} ${report.problem.advice}`, /may|allowed|permission/i);
  assert.deepEqual(report.answers, []);
});

test("an agent answers in the section that was chosen for it, and in a popup when asked to", async () => {
  const owner = await newCompany();
  const content = { instructions: "Look", answers: [{ key: "a", label: "A", type: "text" }] };
  const input = {
    kind: "agent",
    module: "job",
    name: "Notes agent",
    content: { ...content, section: "notes", popup: true },
  };
  const agent = await save(owner.token, input);
  await get(owner.token, `/automation-templates/${agent.id}`, put({ is_active: true }));
  const job = await get(owner.token, "/recruiter/jobs", {
    json: {
      title: "Cook",
      description: "Text",
      company_name: "A",
      location: "Pune",
      job_type: "contract",
      status: "active",
    },
  });
  const { reports } = await get(owner.token, `/agent-reports/job/${job.id}`);
  const shown = reports.find((report) => report.agent.id === agent.id).agent;
  assert.deepEqual([shown.section, shown.popup], ["notes", true]);
  const wrong = { json: { ...input, content: { ...content, section: "kitchen" } } };
  assert.match(await refusal(owner.token, "/automation-templates", wrong), /^400 .*no such section/);
  const { page_sections } = await get(owner.token, "/automations/catalogue");
  assert.ok(page_sections.job.some(({ key }) => key === "notes"));
});
