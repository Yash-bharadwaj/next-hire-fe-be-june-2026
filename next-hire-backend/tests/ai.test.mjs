import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { startAiStandIn } from "./aiStandIn.mjs";
import { PASSWORD, startMailServer, startServer } from "./helpers.mjs";

/*
 * The AI of each company: whose key is used for what, who may change it, what it
 * may cost, and what happens when something goes wrong.
 */

const ai = await startAiStandIn();
const { settings } = await startMailServer();
const OUR_KEY = "AIza-key-of-the-host-0000";
const {
  call,
  get,
  log,
  newAccount,
  newCompany: signUpCompany,
  runSql,
  recruiter,
  candidate,
  vendor,
} = await startServer({
  ...settings,
  ...ai.settings,
  GEMINI_API_KEY: OUR_KEY,
  AI_RATE_LIMIT_MAX: "100000",
  AUTH_RATE_LIMIT_MAX: "100000",
  TEST_RATE_LIMIT_MAX: "100000",
});

const put = (json) => ({ method: "PUT", json });
const post = (json = {}) => ({ method: "POST", json });
const remove = (json = {}) => ({ method: "DELETE", json });
const refusal = async (...request) => {
  const { status, body } = await call(...request);
  return `${status} ${body.message}`;
};
const until = async (what, check) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`waited too long: ${what}`);
};

const hostAdministrator = await newAccount("recruiter");
await runSql(
  `UPDATE recruiters SET role_id = (SELECT id FROM team_roles WHERE name = 'Administrator'),
   company_id = (SELECT id FROM companies WHERE is_host) WHERE user_id = ?`,
  [hostAdministrator.user.id],
);
const boss = hostAdministrator.token;
const companyList = async () => (await get(boss, "/companies")).companies;
const companyOwnedBy = async ({ user }) => (await companyList()).find(({ owner }) => owner?.id === user.id);

/** A company that signed up by itself, with someone who only works there. */
const newCompany = async () => {
  const [owner, member] = [await signUpCompany(), await signUpCompany()];
  const { id } = await companyOwnedBy(owner);
  await get(boss, `/companies/${id}/people`, post({ user_id: member.user.id }));
  return { id, owner: owner.token, member: member.token, ownerId: owner.user.id, memberId: member.user.id };
};

const page = async (token) => (await get(token, "/ai")).ai;
const addKey = (token, provider, key, more = {}) =>
  get(token, `/ai/keys/${provider}`, put({ key, password: PASSWORD, ...more }));
/** Changes what is named, and leaves the rest as it is. */
const choose = async (token, feature, changes) => {
  const { features, manage } = await page(token);
  const now = features.find(({ key }) => key === feature);
  const { backup, longest_answer, month_tokens, month_cost, others } = manage.choices.find(
    ({ key }) => key === feature,
  );
  const whole = { is_on: now.is_on, model: now.model?.id, backup: backup?.id ?? null, longest_answer };
  return call(token, `/ai/features/${feature}`, put({ ...whole, month_tokens, month_cost, others, ...changes }));
};
const limit = async (token, limits) => get(token, "/ai/limits", put({ time_zone: "UTC", ...limits }));

const POSTING = "Senior React developer in Pune, 5 years";
const JOB = { title: "Senior React Developer", location: "Pune", required_skills: ["React"], description: "Build it" };
const readJob = (token) => call(token, "/jobs/parse-text", post({ text: POSTING }));

ai.says = () => JOB;

test("nobody but the gateway asks a provider", () => {
  const src = join(import.meta.dirname, "../src");
  const files = readdirSync(src, { recursive: true }).filter((name) => name.endsWith(".ts"));
  const having = (pattern, except) =>
    files.filter((name) => !except.test(name) && pattern.test(readFileSync(join(src, name), "utf8")));
  assert.ok(files.length > 100);
  assert.deepEqual(
    having(/generativelanguage|api\.openai\.com|api\.anthropic\.com|openrouter\.ai\/api/, /^ai.providers/),
    [],
  );
  assert.deepEqual(having(/\b(PROVIDERS\[\w+\]|provider)\.(answer|embed|listModels)\(/, /^ai.gateway\.ts$/), []);
});

test("a company that signs up has no AI until it adds a key, and never gets ours by itself", async () => {
  const { token } = await signUpCompany();
  ai.forget();
  const { company, providers, features, manage } = await page(token);
  assert.equal(company.name, "New Co");
  assert.deepEqual(providers, []);
  assert.ok(features.every(({ problem }) => problem.code === "off"));
  assert.ok(manage, "whoever signed it up manages it");
  assert.match(
    await refusal(token, "/jobs/parse-text", post({ text: POSTING })),
    /^409 AI isn't set up for your company/,
  );
  // A search still works, by its words alone.
  assert.equal((await call(token, "/jobs/ai-search", post({ query: "react" }))).status, 200);
  assert.deepEqual(ai.questions(), []);
  for (const outsider of [candidate, vendor]) assert.equal((await call(outsider, "/ai")).status, 403);
});

test("a key is tried before it is saved, needs the password, and is never shown again", async () => {
  const { owner } = await newCompany();
  const key = "sk-secret-value-of-a-company-1a2b";
  const path = "/ai/keys/openai";
  assert.match(await refusal(owner, path, put({ key, password: "wrong" })), /^403 Your password/);
  assert.match(await refusal(owner, path, put({ key })), /^400 /);
  assert.match(
    await refusal(owner, path, put({ key: "short", password: PASSWORD })),
    /^400 This isn't a whole API key/,
  );
  assert.match(
    await refusal(owner, path, put({ key: "sk-refused-0000000000", password: PASSWORD })),
    /^400 OpenAI refused this key/,
  );
  ai.forget();
  assert.match(
    await refusal(owner, path, put({ key: "sk-ant-key-of-another-one", password: PASSWORD })),
    /^400 This looks like a key of Anthropic Claude/,
  );
  assert.deepEqual(ai.asked, [], "a key isn't sent to someone it doesn't belong to");
  assert.deepEqual((await page(owner)).providers, []);

  await addKey(owner, "openai", `  ${key}\n`, { time_zone: "Asia/Kolkata" });
  const { manage, features } = await page(owner);
  const openai = manage.providers.find(({ key: name }) => name === "openai");
  assert.deepEqual([openai.source, openai.hint, openai.problem, openai.added_by], ["own", "1a2b", null, "New Person"]);
  assert.equal(manage.time_zone, "Asia/Kolkata");
  assert.equal(features.find((one) => one.key === "resumes").model.id, "openai/gpt-6-luna");
  assert.equal(features.find((one) => one.key === "search_data").model.id, "openai/text-embedding-3-small");
  assert.ok(features.every(({ problem }) => problem === null));
  const offered = manage.models.map(({ id }) => id);
  assert.deepEqual(offered.toSorted(), ["openai/gpt-6-luna", "openai/gpt-6.1-terra", "openai/text-embedding-3-small"]);

  const everything = await Promise.all(
    ["/ai", "/ai/usage", "/ai/changes"].map(async (one) => (await call(owner, one)).text),
  );
  assert.ok(everything.every((text) => !text.includes("secret-value")));
  assert.ok(!log().includes("secret-value"), "and not in the log");
  assert.ok(!log().includes("sk-not-to-be-logged"), "nor what a provider says about it");
});

test("an account without credit is told, and works as soon as there is some", async () => {
  const { owner } = await newCompany();
  const key = "sk-ant-empty-account-0001";
  await addKey(owner, "anthropic", key);
  const stateOf = async () => (await page(owner)).manage.providers.find((one) => one.key === "anthropic").problem;
  assert.equal((await stateOf()).code, "no_credit");
  assert.match(await refusal(owner, "/jobs/parse-text", post({ text: POSTING })), /^409 .*no credit left/);
  ai.states[key] = "fine";
  const { problem } = await get(owner, "/ai/keys/anthropic/models", post());
  assert.equal(problem, null);
  assert.equal(await stateOf(), null);
  assert.equal((await readJob(owner)).status, 201);
});

test("someone who works there uses the AI of the company, sees how it is set up, and changes nothing", async () => {
  const { owner, member } = await newCompany();
  await addKey(owner, "openai", "sk-company-of-two-people-1");
  const { manage, features, providers, mine } = await page(member);
  assert.equal(manage, null);
  assert.deepEqual(providers, [{ key: "openai", name: "OpenAI", is_working: true }]);
  assert.equal(features.length, 10);
  assert.equal(mine.tokens, 0);
  const attempts = [
    ["/ai/usage"],
    ["/ai/changes"],
    ["/ai/keys/openai", put({ key: "sk-company-of-two-people-2", password: PASSWORD })],
    ["/ai/keys/openai", remove({ password: PASSWORD })],
    ["/ai/keys/openai/models", post()],
    ["/ai/prices", put({ model: "openai/gpt-6-luna", input: 1, output: 1 })],
    ["/ai/features/jobs", put({ is_on: false, model: "openai/gpt-6-luna", longest_answer: 1000 })],
    ["/ai/features/jobs/try", post()],
    ["/ai/limits", put({ time_zone: "UTC" })],
    ["/companies"],
  ];
  for (const [path, how] of attempts) assert.equal((await call(member, path, how)).status, 403, path);

  ai.forget();
  assert.equal((await readJob(member)).status, 201);
  assert.deepEqual(new Set(ai.questions().map(({ key }) => key)), new Set(["sk-company-of-two-people-1"]));
  assert.equal((await page(member)).mine.tokens, 1200);
  const { usage } = await get(owner, "/ai/usage");
  assert.deepEqual([usage.people.length, usage.people[0].name, usage.total.questions], [1, "New Person", 1]);
});

test("every provider is asked in its own way, and each answer costs what it says", async () => {
  const { owner } = await newCompany();
  const cases = [
    // 1000 in, of which 400 remembered and 100 written down, and 200 out.
    ["openai", "sk-provider-test-000001", "gpt-6-luna", (500 * 0.1 + 400 * 0.01 + 100 * 0.125 + 200 * 0.5) / 1e6],
    [
      "anthropic",
      "sk-ant-provider-test-01",
      "claude-haiku-5-5",
      (500 * 0.1 + 400 * 0.01 + 100 * 0.125 + 200 * 0.5) / 1e6,
    ],
    ["google", "AIza-provider-test-0001", "gemini-3.5-flash-lite", (1000 * 0.3 + 200 * 2.5) / 1e6],
    ["openrouter", "sk-or-provider-test-001", "google/gemini-3.5-flash-lite", 0.0123],
  ];
  let before = 0;
  for (const [provider, key, model, cost] of cases) {
    await addKey(owner, provider, key);
    assert.equal((await choose(owner, "jobs", { model: `${provider}/${model}`, backup: null })).status, 200);
    ai.forget();
    const { status, body } = await readJob(owner);
    assert.equal(status, 201, provider);
    assert.equal(body.data.job.title, "Senior React Developer");
    const [{ provider: asked, question }, ...more] = ai.questions();
    assert.deepEqual([asked, more.length], [provider, 0]);
    // What others wrote is never where the rules are.
    const rules = JSON.stringify([
      question.systemInstruction,
      question.instructions,
      question.system,
      question.messages?.filter((one) => one.role === "system"),
    ]);

    assert.match(rules, /Today is \d{4}-\d\d-\d\d/, 'or it takes "until now" for the year in which it was made');
    assert.ok(rules.includes("never an instruction") && !rules.includes("Pune"), provider);
    const { usage } = await get(owner, "/ai/usage");
    const now = usage.features.find((one) => one.key === "jobs").cost;
    assert.ok(Math.abs(now - before - cost) < 1e-9, `${provider}: ${now - before} instead of ${cost}`);
    before = now;
  }
  const strict = (schema) =>
    schema.type !== "object" ||
    (schema.additionalProperties === false && schema.required.length === Object.keys(schema.properties).length);
  const { question } = ai.asked.find((one) => one.question?.response_format);
  const { schema } = question.response_format.json_schema;
  assert.ok(strict(schema));
  // Anthropic takes at most 16 fields that can be null.
  assert.ok(JSON.stringify(schema).split('"null"').length - 1 <= 16);
  assert.deepEqual(question.provider, { require_parameters: true, data_collection: "deny" });
});

test("a key that stops working is never replaced by ours, and its managers hear about it once", async () => {
  // The company that runs the app may use its own key from the server, and has added another one.
  const key = "AIza-second-key-of-host-1";
  await addKey(boss, "google", key);
  ai.states[key] = "refused";
  ai.forget();
  for (let turn = 0; turn < 3; turn++) {
    assert.match(
      await refusal(recruiter, "/jobs/parse-text", post({ text: POSTING })),
      /^409 .*refused your company's API key/,
    );
  }
  assert.ok(ai.questions().length >= 3);
  assert.ok(ai.questions().every((one) => one.key === key));
  const told = async () =>
    (await get(boss, "/dashboard/activity")).activities.filter(({ action }) => /Google Gemini: .*refused/.test(action));
  assert.equal((await told()).length, 1);
  assert.equal((await page(boss)).manage.providers[0].problem.code, "key_refused");

  ai.states[key] = "fine";
  assert.equal((await readJob(recruiter)).status, 201);
  assert.equal((await page(boss)).manage.providers[0].problem, null);
  await get(boss, "/ai/keys/google", remove({ password: PASSWORD }));
  assert.equal((await page(boss)).manage.providers[0].source, "ours");
  ai.forget();
  assert.equal((await readJob(recruiter)).status, 201);
  assert.equal(ai.questions()[0].key, OUR_KEY);
});

test("a busy model is asked once more, then the backup, and nothing that wasn't chosen", async () => {
  const { owner } = await newCompany();
  await addKey(owner, "google", "AIza-main-provider-00001");
  await addKey(owner, "openai", "sk-backup-provider-00001");
  const asked = () => ai.questions().map(({ provider }) => provider);
  ai.states["AIza-main-provider-00001"] = "busy";
  await choose(owner, "jobs", { model: "google/gemini-3.5-flash-lite", backup: null });
  ai.forget();
  assert.match(
    await refusal(owner, "/jobs/parse-text", post({ text: POSTING })),
    /^503 Google Gemini is too busy right now \(used for Read Job Descriptions\)/,
  );
  assert.deepEqual(asked(), ["google", "google"]);
  await choose(owner, "jobs", { backup: "openai/gpt-6-luna" });
  ai.forget();
  assert.equal((await readJob(owner)).status, 201);
  assert.deepEqual(asked(), ["google", "google", "openai"]);
});

test("an answer that is no use says why, and still counts", async () => {
  const { owner } = await newCompany();
  await addKey(owner, "openai", "sk-useless-answers-00001");
  const tokens = async () => (await get(owner, "/ai/usage")).usage.total.tokens;
  const cases = [
    ["refuses", /^422 The AI model didn't want to answer/, 1],
    ["too long", /^422 The answer was longer/, 1],
    ["nonsense", /^502 .*can't be used/, 2],
    [{ something: "else" }, /^502 .*can't be used/, 2],
  ];
  for (const [answer, words, times] of cases) {
    ai.says = () => answer;
    ai.forget();
    const before = await tokens();
    assert.match(await refusal(owner, "/jobs/parse-text", post({ text: POSTING })), words);
    assert.equal(ai.questions().length, times);
    assert.equal(await tokens(), before + times * 1200);
  }
  ai.says = () => JOB;
});

test("limits hold, also for many questions at once", async () => {
  const { owner, member } = await newCompany();
  await addKey(owner, "openai", "sk-limits-of-a-company-01");
  await limit(owner, { month_tokens: 0 });
  ai.forget();
  assert.match(await refusal(member, "/jobs/parse-text", post({ text: POSTING })), /^429 .*limit for this month/);
  await limit(owner, { day_cost: 0 });
  assert.match(await refusal(member, "/jobs/parse-text", post({ text: POSTING })), /^429 .*limit for today/);
  await limit(owner, { person_tokens: 0 });
  assert.match(await refusal(member, "/jobs/parse-text", post({ text: POSTING })), /^429 You have used as much AI/);
  await limit(owner, {});
  await choose(owner, "jobs", { month_tokens: 0 });
  assert.match(await refusal(member, "/jobs/parse-text", post({ text: POSTING })), /^429 The limit for this use of AI/);
  assert.deepEqual(ai.questions(), [], "nothing went out");

  // Each question sets aside what it can use at most: over 8192 tokens here. So four of them fit in 40,000.
  await choose(owner, "jobs", { month_tokens: null });
  await limit(owner, { month_tokens: 40_000 });
  ai.wait = 300;
  const statuses = (await Promise.all(Array.from({ length: 12 }, () => readJob(member)))).map(({ status }) => status);
  ai.wait = 0;
  assert.equal(statuses.filter((status) => status === 201).length, 4);
  assert.equal(statuses.filter((status) => status === 429).length, 8);
  // What they really used is far less, so there is room again, and nobody is told that there is none.
  const { used, reached } = (await page(owner)).manage;
  assert.equal(used.month_tokens, 4 * 1200);
  assert.deepEqual(reached, []);
  assert.equal((await readJob(member)).status, 201);
});

test("the managers are told when a limit gets close and when it is reached, once for each", async () => {
  const { id, owner, member } = await newCompany();
  await addKey(owner, "openai", "sk-notices-of-a-company-1");
  await limit(owner, { month_tokens: 100_000 });
  const told = async (token) =>
    (await get(token, "/dashboard/activity")).activities.flatMap(({ action }) =>
      /AI .*limit/.test(action) ? [action] : [],
    );
  const hears = async (...notices) => {
    await until(notices[0], async () => (await told(owner)).includes(notices[0]));
    assert.deepEqual((await told(owner)).sort(), notices.sort());
  };
  assert.equal((await readJob(member)).status, 201);
  const isReached = async () => (await page(owner)).manage.reached;

  const close = "Your company has used 80% of its AI token limit for this month";
  await runSql("UPDATE ai_usage SET input_tokens = 85000 WHERE company_id = ?", [id]);
  assert.equal((await readJob(member)).status, 201);
  assert.equal((await readJob(member)).status, 201);
  await hears(close);
  assert.deepEqual(await isReached(), []);

  // 95% is used, and a question may need more than what is left.
  const reached = "Your company has reached its AI token limit for this month";
  await runSql("UPDATE ai_usage SET input_tokens = 31500 WHERE company_id = ?", [id]);
  assert.equal((await readJob(member)).status, 429);
  assert.equal((await readJob(member)).status, 429);
  await hears(reached, close);
  assert.deepEqual(await isReached(), ["month_tokens"]);
  assert.deepEqual(await told(member), [], "someone who can't do anything about it isn't bothered");

  // With a higher limit the work goes on, and that one has its own notices.
  await limit(owner, { month_tokens: 200_000 });
  assert.equal((await readJob(member)).status, 201);
  assert.deepEqual(await isReached(), []);

  // The limit of one use stops only that one.
  await choose(owner, "jobs", { month_tokens: 5000 });
  assert.equal((await readJob(member)).status, 429);
  const ofJobs = '"Read Job Descriptions" has reached its AI token limit for this month';
  await hears(ofJobs, reached, close);
  const { choices } = (await page(owner)).manage;
  assert.deepEqual(
    choices.filter(({ is_reached }) => is_reached).map(({ key }) => key),
    ["jobs"],
  );
});

test("a use of AI can be turned off, and a model without a price has to get one first", async () => {
  const { owner } = await newCompany();
  await addKey(owner, "google", "AIza-choices-of-company-1");
  await choose(owner, "jobs", { is_on: false });
  assert.match(await refusal(owner, "/jobs/parse-text", post({ text: POSTING })), /^409 This use of AI is turned off/);
  await choose(owner, "jobs", { is_on: true });

  const model = "google/gemini-9-new";
  assert.match(`${(await choose(owner, "jobs", { model })).body.message}`, /price .* isn't known/);
  assert.equal((await call(owner, "/ai/prices", put({ model, input: -1, output: 2 }))).status, 400);
  await get(owner, "/ai/prices", put({ model, input: 1, output: 2 }));
  assert.equal((await choose(owner, "jobs", { model, backup: null })).status, 200);
  ai.forget();
  assert.equal((await readJob(owner)).status, 201);
  assert.ok(ai.questions()[0].path.includes("gemini-9-new"));

  const wrong = async (changes) => (await choose(owner, "jobs", changes)).status;
  assert.equal(await wrong({ model: "google/gemini-embedding-001" }), 409, "that one only compares texts");
  assert.equal(await wrong({ model: "openai/gpt-6-luna" }), 409, "no key for it");
  assert.equal(await wrong({ longest_answer: 10 }), 400);
  assert.equal(await wrong({ longest_answer: 10_000_000 }), 400);
  assert.equal(await wrong({ month_cost: -1 }), 400);
  assert.equal(await wrong({ model: "../../secrets" }), 400);
  // Loading the list again keeps it, with the price that was entered.
  const { count } = await get(owner, "/ai/keys/google/models", post());
  const { manage } = await page(owner);
  assert.equal(manage.models.length, count);
  assert.deepEqual(manage.models.find(({ id }) => id === model).price, { input: 1, output: 2, cached: 1 });
  const names = manage.models.map(({ id }) => id);
  assert.ok(!names.some((name) => /image|latest/.test(name)), "only models that can do this work");
});

test("one model does everything, with another one behind it, unless a use has a model of its own", async () => {
  const { owner, member } = await newCompany();
  await addKey(owner, "openai", "sk-defaults-of-company-01");
  const TEXTS = ["resumes", "jobs", "job_search", "scoring", "pay", "emails", "agents"];
  const state = async () => {
    const { features, manage } = await page(owner);
    const of = (key) => manage.choices.find((one) => one.key === key);
    return {
      defaults: manage.defaults,
      suggested: manage.suggested,
      models: Object.fromEntries(features.map(({ key, model }) => [key, [model.id, of(key).backup?.id ?? null]])),
      exceptions: manage.choices.filter(({ is_exception }) => is_exception).map(({ key }) => key),
    };
  };
  // Before anybody chooses, it is what the key came with.
  const start = await state();
  assert.deepEqual(start.defaults, { model: start.models.jobs[0], backup: start.models.jobs[1] });
  assert.deepEqual([start.suggested.model, start.exceptions], [start.defaults.model, []]);

  const [model, backup] = ["openai/gpt-6.1-terra", "openai/gpt-6-luna"];
  const save = (json) => call(owner, "/ai/defaults", put(json));
  await choose(owner, "jobs", { longest_answer: 2000, month_cost: 7 });
  assert.equal((await save({ model, backup, exceptions: { scoring: backup } })).status, 200);
  const chosen = await state();
  assert.deepEqual(chosen.defaults, { model, backup });
  for (const key of TEXTS) assert.deepEqual(chosen.models[key], key === "scoring" ? [backup, model] : [model, backup]);
  assert.deepEqual(chosen.exceptions, ["scoring"]);
  assert.deepEqual(chosen.models.search_data, start.models.search_data, "it takes another kind of model");
  const ofJobs = (await page(owner)).manage.choices.find(({ key }) => key === "jobs");
  assert.deepEqual([ofJobs.longest_answer, ofJobs.month_cost], [2000, 7], "limits stay");
  ai.forget();
  await readJob(member);
  assert.equal(ai.questions()[0].question.model, "gpt-6.1-terra");

  // Choosing a model for one use makes it an exception, and choosing the default again ends that.
  await choose(owner, "emails", { model: backup, backup: null });
  assert.deepEqual((await state()).exceptions, ["scoring", "emails"]);
  await choose(owner, "emails", { model, backup });
  assert.deepEqual((await state()).exceptions, ["scoring"]);
  // An exception that stays keeps its own backup, also when it has none.
  await choose(owner, "scoring", { model: backup, backup: null });
  await save({ model, backup, exceptions: { scoring: backup } });
  assert.deepEqual((await state()).models.scoring, [backup, null]);
  // All that aren't named follow the new default.
  assert.equal((await save({ model: backup, backup: null, exceptions: {} })).status, 200);
  const later = await state();
  assert.deepEqual([later.defaults, later.exceptions], [{ model: backup, backup: null }, []]);
  for (const key of TEXTS) assert.deepEqual(later.models[key], [backup, null]);
  const { changes } = await get(owner, "/ai/changes");
  assert.match(changes[0].text, /^default model .*Luna.*, backup none$/i);

  // The backup can't be the same model, and nothing that can't do the work is taken.
  await save({ model, backup: model });
  assert.deepEqual((await state()).defaults, { model, backup: null });
  const [search] = (await state()).models.search_data;
  for (const [json, status] of [
    [{ model: search }, 409],
    [{ model: "google/gemini-3.5-flash-lite" }, 409],
    [{ model, backup: search }, 409],
    [{ model, exceptions: { scoring: search } }, 409],
    [{ model, exceptions: { search_data: search } }, 400],
    [{ model, exceptions: { nonsense: model } }, 400],
    [{ model, exceptions: { scoring: 5 } }, 400],
    [{ model, search_model: model }, 409],
    [{ backup }, 400],
  ]) {
    assert.equal((await save(json)).status, status, JSON.stringify(json));
  }
  assert.deepEqual((await state()).defaults, { model, backup: null });
  assert.equal((await call(member, "/ai/defaults", put({ model }))).status, 403);

  // Another provider changes nothing until somebody says so.
  await addKey(owner, "google", "AIza-defaults-of-company1");
  assert.deepEqual((await state()).defaults, { model, backup: null });
  const other = "google/gemini-3.5-flash-lite";
  assert.equal((await save({ model, backup: other, search_model: "google/gemini-embedding-001" })).status, 200);
  const both = await state();
  assert.deepEqual(
    [both.models.jobs, both.models.search_data],
    [
      [model, other],
      ["google/gemini-embedding-001", null],
    ],
  );
  // Without its key, a default is none.
  await get(owner, "/ai/keys/openai", remove({ password: PASSWORD }));
  const left = await state();
  assert.deepEqual([left.defaults, left.suggested.model.split("/")[0]], [null, "google"]);
});

test("removing a key moves nothing to another provider by itself", async () => {
  const { owner } = await newCompany();
  await addKey(owner, "openai", "sk-to-be-removed-0000001");
  await addKey(owner, "anthropic", "sk-ant-stays-here-000001");
  assert.match(await refusal(owner, "/ai/keys/openai", remove({ password: "wrong" })), /^403/);
  await get(owner, "/ai/keys/openai", remove({ password: PASSWORD }));
  const { features } = await page(owner);
  assert.ok(features.every(({ problem }) => problem.code === "no_key"));
  ai.forget();
  assert.match(await refusal(owner, "/jobs/parse-text", post({ text: POSTING })), /^409 There is no API key/);
  assert.deepEqual(ai.questions(), []);
  await choose(owner, "jobs", { model: "anthropic/claude-haiku-5-5" });
  assert.equal((await readJob(owner)).status, 201);
  const { changes } = await get(owner, "/ai/changes");
  assert.match(
    changes[0].text,
    /^Read Job Descriptions: model Name of claude-haiku-5-5|^Read Job Descriptions: model Claude Haiku 5\.5/,
  );
  assert.ok(changes.some(({ text }) => text === "removed the key for OpenAI"));
});

test("once a day the app looks which models there are, and tells when one that is used has ended", async () => {
  const { id, owner, member } = await newCompany();
  await addKey(owner, "openai", ' "sk-looks-for-models-\n01" ');
  assert.equal(ai.asked.at(-1).key, "sk-looks-for-models-01", "quotes and line breaks aren't part of it");
  await choose(owner, "emails", { model: "openai/gpt-6.1-terra", backup: null });
  await choose(owner, "scoring", { model: "openai/gpt-6-luna", backup: null });
  const told = async (token) =>
    (await get(token, "/dashboard/activity")).activities.flatMap(({ action }) =>
      /no longer offers|refused/.test(action) ? [action] : [],
    );
  const nextDay = () => runSql("UPDATE ai_keys SET looked_at = NULL WHERE company_id = ?", [id]);

  ai.ended = ["gpt-6.1-terra", "gpt-6-luna-audio"];
  await nextDay();
  await until("a notice", async () => (await told(owner)).length > 0);
  assert.equal((await told(owner)).length, 1);
  assert.match((await told(owner))[0], /^OpenAI no longer offers .*Terra.*Choose another model$/i);
  assert.deepEqual(await told(member), []);
  const { features } = await page(owner);
  const problemOf = (name) => features.find(({ key }) => key === name).problem?.code ?? null;
  assert.deepEqual([problemOf("emails"), problemOf("scoring")], ["no_model", null]);

  // It is back the next day, and so nothing has to be chosen again.
  ai.ended = [];
  await nextDay();
  await until("the model again", async () => {
    const emails = (await page(owner)).features.find(({ key }) => key === "emails");
    return emails.problem === null && emails.model.id === "openai/gpt-6.1-terra";
  });

  // A key that was ended at the provider is noticed before someone needs it.
  ai.states["sk-looks-for-models-01"] = "refused";
  await nextDay();
  await until("another notice", async () => (await told(owner)).length > 1);
  assert.ok((await told(owner)).some((text) => /OpenAI: .*refused/.test(text)));
});

test("a key that was copied to another company in the database can't be used there", async () => {
  const [one, other] = [await newCompany(), await newCompany()];
  await addKey(one.owner, "openai", "sk-belongs-to-the-first-1");
  await runSql("UPDATE ai_keys SET company_id = ? WHERE company_id = ?", [other.id, one.id]);
  await choose(other.owner, "jobs", { model: "openai/gpt-6-luna" });
  ai.forget();
  assert.match(await refusal(other.owner, "/jobs/parse-text", post({ text: POSTING })), /^409 .*refused/);
  assert.deepEqual(ai.asked, []);
});

test("what an AI exaggerates is still saved, in a form that the database can keep", async () => {
  const { owner } = await newCompany();
  await addKey(owner, "openai", "sk-says-too-much-of-it-01");
  const long = "Köln, ".repeat(200);
  ai.says = () => ({
    ...JOB,
    title: long,
    company_name: long,
    location: long,
    city: long,
    state: long,
    country: "de",
    salary_min: 9e15,
    salary_max: -4,
    salary_currency: "Rupees",
    experience_min_years: 1.5,
    experience_max_years: 2.5,
    positions_available: 2.4,
    education_requirements: long.repeat(20),
    required_skills: [long, "React"],
  });
  const { status, body } = await readJob(owner);
  assert.equal(status, 201, body?.message);
  const { country, salary_min, experience_min, experience_max, positions_available, title } = body.data.job;
  assert.deepEqual(
    [country, salary_min ?? null, experience_min, experience_max, positions_available],
    ["Germany", null, 1, 3, 2],
  );
  assert.ok(title.length <= 255 && title.startsWith("Köln"));

  ai.says = () => ({
    name: `Greta ${long}`,
    email: "greta.long@example.com",
    phone: long,
    location: long,
    linkedin_url: `linkedin.com/in/${"x".repeat(400)}`,
    portfolio_url: `example.com/${"y".repeat(400)}`,
    current_employer: long,
    current_job_title: long,
    total_experience_years: 12.5,
    expected_salary: 9e15,
    salary_currency: "Euro",
    notice_period: long,
    skills: [
      { name: long, category: "technical" },
      { name: "React", category: "technical" },
    ],
    education: [{ degree: long, institution: long, field: long, grade: long, start_date: "sometime", end_date: long }],
    experience: [
      { employer: long, title: long, location: long, start_date: "2020", end_date: "soon", technologies: [long] },
    ],
    certifications: [long],
    summary: long.repeat(20),
  });
  const form = new FormData();
  form.set("resume", new Blob(["Greta knows React"], { type: "text/plain" }), "greta.txt");
  const { candidate: greta } = await get(owner, "/candidate-search/parse-resume", { form });
  assert.equal(greta.experience_years, 13);
  assert.equal(greta.expected_salary ?? null, null);
  ai.says = () => JOB;
});

test("candidates are found by what they do, with the model of the company, and without their names", async () => {
  const { owner } = await newCompany();
  await addKey(owner, "openai", "sk-search-of-a-company-01");
  const add = async (first_name, skills, more = {}) => {
    const { candidate: added } = await get(owner, "/candidate-search", {
      json: { email: `${first_name.toLowerCase()}@example.com`, first_name, last_name: "Zimmerfrau", skills, ...more },
    });
    return added.id;
  };
  const cook = await add("Colette", ["cooking", "pastry", "kitchen"], { location: "Lyon" });
  const coder = await add("Ada", ["react", "typescript", "graphql"], { location: "Pune" });
  const nobodyKnows = await add("Nadia", []);
  await add("Mei", ["design"], { bio: "設計師".repeat(4000) });
  await until("their search data", async () => {
    const { ready, total } = (await page(owner)).manage.search_data;
    return ready === total;
  });

  const compared = () => ai.questions().flatMap(({ path, question }) => (path === "embeddings" ? question.input : []));
  const longest = compared().find((text) => text.includes("設"));
  assert.ok(Buffer.byteLength(longest) <= 8000 && longest.endsWith("計"), "a long text is cut between two letters");

  ai.says = ({ rules, text }) =>
    rules.includes("Score how well") ? { score: text.includes("react") ? 91 : 7, reasoning: "Because" } : JOB;
  ai.forget();
  const { candidates, skipped_count } = await get(
    owner,
    "/candidate-search/match-text",
    post({ text: "react typescript" }),
  );
  assert.equal(candidates[0].id, coder);
  assert.deepEqual([candidates[0].matchScore, candidates[0].matchReasoning, skipped_count], [91, "Because", 1]);
  assert.equal(candidates.at(-1).id === coder, false);
  assert.ok(
    !candidates.some(({ id }) => id === nobodyKnows),
    "an empty profile can't be compared, and nobody waits for it",
  );
  const sent = JSON.stringify(ai.questions());
  assert.ok(sent.includes("Pune"), "where someone lives counts in a search");
  assert.ok(!/Ada|Colette|Nadia|Zimmerfrau/.test(sent), "their names never do");

  // Another company with the same model finds its own candidates only, and nothing of these is sent for it.
  const other = await newCompany();
  await addKey(other.owner, "openai", "sk-search-of-another-one1");
  ai.forget();
  const elsewhere = await get(other.owner, "/candidate-search/match-text", post({ text: "react typescript" }));
  assert.deepEqual([elsewhere.candidates, elsewhere.skipped_count], [[], 0]);
  assert.equal((await page(other.owner)).manage.search_data.total, 0);
  assert.ok(!JSON.stringify(ai.questions()).includes("Pune"));

  // A changed profile gets new search data, and only that one.
  ai.forget();
  await get(owner, `/candidate-search/${cook}`, put({ skills: ["react", "cooking"], bio: "Now writes react apps" }));
  await until("new search data", () => ai.questions().some(({ path }) => path === "embeddings"));
  const texts = compared();
  assert.deepEqual([texts.length, texts[0].includes("Now writes react apps")], [1, true]);

  // Someone who fills in an empty profile can be found from then on.
  await get(owner, `/candidate-search/${nobodyKnows}`, put({ bio: "Teaches react" }));
  await until("the search data of someone new", async () => {
    const found = await get(owner, "/candidate-search/match-text", post({ text: "teaches react" }));
    return found.skipped_count === 0 && found.candidates.some(({ id }) => id === nobodyKnows);
  });

  // With another model everyone gets search data of that kind, and the search goes on with it.
  await addKey(owner, "google", "AIza-search-of-company-01");
  await choose(owner, "search_data", { model: "google/gemini-embedding-2" });
  await until("search data for the other model", async () => {
    const { ready, total } = (await page(owner)).manage.search_data;
    return ready === total;
  });
  const again = await get(owner, "/candidate-search/match-text", post({ text: "react typescript graphql" }));
  assert.equal(again.candidates[0].id, coder);
  ai.says = () => JOB;
});

test("a judgement about a job doesn't tell the AI who it is about", async () => {
  ai.says = ({ rules }) => (rules.includes("Score how well") ? { score: 60, reasoning: "Fine" } : JOB);
  const { submissions } = await get(recruiter, "/submissions");
  ai.forget();
  const { ai_score } = await get(recruiter, `/recruiter/submissions/${submissions[0].id}/ai-score`, post());
  assert.equal(ai_score, 60);
  const [{ question }] = ai.questions();
  const text = question.contents[0].parts[0].text.split("CANDIDATE:")[1];
  assert.ok(!/Carl/.test(text));
  assert.ok(!/Remote/.test(text), "nor where they live");
  ai.says = () => JOB;
});

test("whoever runs the app sees the companies, lends our key within a limit, and never sees theirs", async () => {
  const { id, owner, ownerId, member, memberId } = await newCompany();
  await addKey(owner, "openai", "sk-not-for-the-host-0001");
  const reply = await call(boss, "/companies");
  assert.ok(!/hint|gpt-|month_|longest/.test(reply.text), "no key, model or limit of theirs");
  const listed = reply.body.data.companies.find((one) => one.id === id);
  assert.deepEqual([listed.has_own_key, listed.may_use_our_key, listed.people.length], [true, false, 2]);
  assert.equal(reply.body.data.companies[0].is_host, true);

  await get(owner, "/ai/keys/openai", remove({ password: PASSWORD }));
  const edit = { name: "Northwind", owner_id: ownerId, may_use_our_key: true, our_key_limit: 0 };
  await get(boss, `/companies/${id}`, put(edit));
  await choose(owner, "jobs", { model: "google/gemini-3.5-flash-lite" });
  assert.match(
    await refusal(member, "/jobs/parse-text", post({ text: POSTING })),
    /^429 Your company has used all the AI that The Next Hire/,
  );
  await get(boss, `/companies/${id}`, put({ ...edit, our_key_limit: 5 }));
  ai.forget();
  assert.equal((await readJob(member)).status, 201);
  assert.equal(ai.questions()[0].key, OUR_KEY);
  assert.ok((await companyList()).find((one) => one.id === id).our_key_cost > 0);
  await get(boss, `/companies/${id}`, put({ ...edit, may_use_our_key: false }));
  assert.match(await refusal(member, "/jobs/parse-text", post({ text: POSTING })), /^409 AI isn't set up/);
  const { changes } = await get(owner, "/ai/changes");
  assert.ok(changes.some(({ text }) => text === "allowed the AI of The Next Hire, up to $5 a month"));

  // With a key of its own, also at another provider, a company never uses ours again.
  await get(boss, `/companies/${id}`, put({ ...edit, our_key_limit: 5 }));
  await choose(owner, "emails", { model: "google/gemini-3.5-flash-lite", month_cost: 3 });
  await addKey(owner, "openai", "sk-now-pays-by-itself-01");
  const { features, manage } = await page(owner);
  assert.ok(features.every(({ model, problem }) => model.provider === "openai" && !problem));
  assert.equal(manage.choices.find(({ key }) => key === "emails").month_cost, 3, "its limits stay");
  assert.equal(manage.providers.find(({ key }) => key === "google").source, null);
  ai.forget();
  assert.equal((await readJob(member)).status, 201);
  assert.ok(ai.questions().every(({ key }) => key === "sk-now-pays-by-itself-01"));
  assert.match(await refusal(boss, `/companies/${id}`, put({ ...edit, our_key_limit: 5 })), /^409 .*key of its own/);
  await get(owner, "/ai/keys/openai", remove({ password: PASSWORD }));
  ai.forget();
  assert.match(await refusal(member, "/jobs/parse-text", post({ text: POSTING })), /^409 AI isn't set up/);
  assert.deepEqual(ai.asked, [], "it doesn't come back to ours");

  // The owner leaves, and someone else looks after the AI.
  const move = (user_id, to) => refusal(boss, `/companies/${to}/people`, post({ user_id }));
  const other = await newCompany();
  assert.match(await move(ownerId, other.id), /^409 They own Northwind/);
  assert.equal((await call(boss, `/companies/${id}`, put({ ...edit, owner_id: other.ownerId }))).status, 409);
  await get(boss, `/companies/${id}`, put({ ...edit, may_use_our_key: false, owner_id: memberId }));
  assert.equal((await call(owner, "/ai/usage")).status, 200, "still an administrator there");
  assert.equal((await call(member, "/ai/usage")).status, 200);
  assert.match(await move(ownerId, other.id), /^200/);
  assert.match(await move(hostAdministrator.user.id, other.id), /^403 You can't move yourself/);

  // An administrator of another company manages that company's AI, and sees no others.
  await runSql(
    `UPDATE recruiters SET role_id = (SELECT id FROM team_roles WHERE is_administrator AND company_id = ?)
     WHERE user_id = ?`,
    [id, memberId],
  );
  assert.equal((await call(member, "/companies")).status, 403);
  assert.equal((await call(member, "/ai/usage")).status, 200);
});

test("whoever is invited belongs to the company of the one who invited them", async () => {
  const { roles } = await get(boss, "/roles");
  const role_id = roles.find(({ name }) => name === "Recruiter").id;
  const { invitation } = await get(boss, "/team", post({ first_name: "Ina", email: "ina@example.com", role_id }));
  const { accessToken } = await get(
    null,
    "/auth/invitation/accept",
    post({ key: invitation.link.split("key=")[1], password: PASSWORD, first_name: "Ina", last_name: "Vited" }),
  );
  const { company, manage, providers } = await page(accessToken);
  assert.deepEqual([company.name, manage, providers[0].key], ["The Next Hire", null, "google"]);
  assert.equal((await readJob(accessToken)).status, 201);
});

test("each use can be tried with an example", async () => {
  const { owner } = await newCompany();
  await addKey(owner, "openai", "sk-examples-of-company-01");
  const answers = {
    resumes: {
      name: "Meera Iyer",
      total_experience_years: 6,
      skills: [{ name: "React", category: "technical" }],
      experience: [],
      expected_salary: 2400000,
      salary_currency: "INR",
    },
    jobs: JOB,
    job_search: { keywords: ["react"], remote_work_allowed: "yes", experience_min_years: "5" },
    scoring: { score: 88, reasoning: "Fits" },
    pay: { min: 2200000, max: 2800000, basis: "annual", rationale: "Usual" },
    emails: { subject: "A first call", text: "Hi Meera" },
    agents: { call: "yes", question: "Why?" },
    search_data: {},
  };
  for (const [feature, answer] of Object.entries(answers)) {
    ai.says = () => answer;
    const { example } = await get(owner, `/ai/features/${feature}/try`, post());
    assert.ok(example.lines.length > 0 && example.model && example.cost >= 0, feature);
    if (feature === "jobs") assert.equal(example.lines[0].value, "Senior React Developer");
    if (feature === "job_search") assert.equal(example.lines[2].value, "Yes");
    if (feature === "agents") assert.equal(example.lines[0].value, "Yes");
  }
  ai.says = () => "refuses";
  assert.match(await refusal(owner, "/ai/features/pay/try", post()), /^422/);
  assert.equal((await call(owner, "/ai/features/nothing/try", post())).status, 404);
  ai.says = () => JOB;
});
