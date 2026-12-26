import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { startServer } from "./helpers.mjs";

/** Integrations that people describe themselves, and the ready-made ones that work the same way. */
const { call, get, runsOf, newAccount, recruiter } = await startServer({
  AUTOMATION_ALLOW_PRIVATE_ADDRESSES: "true",
  AUTOMATION_RETRY_MS: "20",
});

/** A payroll system with an API: it signs people in, and keeps what it gets. */
const received = [];
let answers = [];
let passes = 0;
const system = createServer((request, reply) => {
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    if (request.url === "/token") {
      passes += 1;
      const isKnown = new URLSearchParams(body).get("client_secret") === "right";
      return reply
        .writeHead(isKnown ? 200 : 401, { "content-type": "application/json" })
        .end(JSON.stringify(isKnown ? { access_token: `pass-${passes}`, expires_in: 3600 } : { error: "wrong" }));
    }
    received.push({ method: request.method, url: request.url, headers: request.headers, body });
    const [status, answer] = answers.shift() ?? [200, { data: { id: 77, tags: ["a"] }, items: [{ code: "x" }] }];
    reply.writeHead(status).end(JSON.stringify(answer));
  });
});
await new Promise((resolve) => system.listen(0, "127.0.0.1", resolve));
after(() => system.close());
const origin = `http://127.0.0.1:${system.address().port}`;

const until = async (what, check) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`waited too long: ${what}`);
};

const HIRE = {
  key: "hire",
  name: "Create an employee",
  method: "POST",
  path: "/teams/{team}/employees",
  fields: [
    { in: "path", name: "team", label: "Team" },
    { in: "query", name: "notify", value: true },
    { in: "header", name: "X-Version", value: "2" },
    { in: "body", name: "source", value: "next-hire" },
    { in: "body", name: "employee.title", label: "Title", required: true },
    { in: "body", name: "employee.seats", label: "Seats", type: "number" },
    { in: "body", name: "employee.remote", label: "Remote", type: "yes_no" },
    { in: "body", name: "employee.skills", label: "Skills", type: "list" },
    { in: "body", name: "notes.0.text", label: "Note" },
  ],
};
const connect = async (more = {}, token = recruiter) =>
  (
    await get(token, "/automation-connections", {
      json: { integration: "own", name: "Payroll", url: `${origin}/v1`, operations: [HIRE], ...more },
    })
  ).connection;
const tryIt = async ({ id }, values, operation = "hire") =>
  (await get(recruiter, `/automation-connections/${id}/test`, { json: { operation, values } })).test;
const TYPED = {
  "path.team": "R&D / Pune",
  "body.employee.title": 'Cook "A"',
  "body.employee.seats": "1,200",
  "body.employee.remote": "Yes",
  "body.employee.skills": "Java, SQL",
};

test("a call is built from its description, and the answer is learned", async () => {
  const connection = await connect({ sign_in: { type: "basic", username: "asha" }, secret: "s3cret" });
  assert.equal(connection.has_secret, true);
  assert(!JSON.stringify(connection).includes("s3cret"));
  const result = await tryIt(connection, TYPED);
  assert.equal(result.problem, null, JSON.stringify(result));
  const sent = received.at(-1);
  assert.equal(sent.method, "POST");
  assert.equal(sent.url, "/v1/teams/R%26D%20%2F%20Pune/employees?notify=true");
  assert.equal(sent.headers["x-version"], "2");
  assert.equal(sent.headers.authorization, `Basic ${Buffer.from("asha:s3cret").toString("base64")}`);
  assert(sent.headers["idempotency-key"]);
  assert.deepEqual(JSON.parse(sent.body), {
    source: "next-hire",
    employee: { title: 'Cook "A"', seats: 1200, remote: true, skills: ["Java", "SQL"] },
  });
  assert.deepEqual(result.learned, ["data.id", "data.tags.0", "items.0.code"]);
  const known = (await get(recruiter, "/automation-connections")).connections.find(({ id }) => id === connection.id);
  assert.deepEqual(known.operations[0].answer, result.learned);

  const count = received.length;
  const wrong = await tryIt(connection, { ...TYPED, "body.employee.seats": "many" });
  assert.equal(wrong.problem.code, "value_missing");
  assert.equal((await tryIt(connection, { ...TYPED, "path.team": ".." })).problem.code, "value_missing");
  assert.equal(received.length, count, "nothing was sent");
});

test("a field name never reaches what the whole server shares", async () => {
  const NAMES = ["__proto__.hacked", "constructor.prototype.hacked", "toString.hacked", "hasOwnProperty.call"];
  const fields = NAMES.map((name) => ({ in: "body", name, value: "hacked" }));
  for (const [format, name] of ["form", undefined].flatMap((format) => NAMES.map((name) => [format, name]))) {
    const made = await call(recruiter, "/automation-connections", {
      json: {
        integration: "own",
        name: "Names",
        url: `${origin}/v1`,
        sign_in: { type: "none" },
        operations: [{ ...HIRE, path: "", format, fields: fields.filter((field) => field.name === name) }],
      },
    });
    const { status, body } = made;
    const isRefused = name.startsWith("__proto__") || (!format && name.startsWith("constructor"));
    assert.equal(status, isRefused ? 400 : 201, `${format} ${name}`);
    if (isRefused) continue;
    assert.equal((await tryIt(body.data.connection, {})).problem, null, `${format} ${name}`);
    const sent = received.at(-1).body;
    const [first, last] = name.split(".");
    assert.equal(sent, format ? `${name}=hacked` : JSON.stringify({ [first]: { [last]: "hacked" } }));
  }
  // The names above would show in what the server makes next.
  assert.equal((await tryIt(await connect({ sign_in: { type: "none" } }), TYPED)).problem, null);
  assert(!received.at(-1).body.includes("hacked"));

  const list = [
    { in: "body", name: "lines.0", value: "a" },
    { in: "body", name: "lines.length", value: 99_999_999 },
  ];
  const odd = await connect({ sign_in: { type: "none" }, operations: [{ ...HIRE, path: "", fields: list }] });
  assert.equal((await tryIt(odd, {})).problem.code, "value_missing");
});

test("every way to sign in", async () => {
  const at = async (sign_in, secret = "right") => {
    await tryIt(await connect({ sign_in, secret }), TYPED);
    return received.at(-1);
  };
  assert.equal((await at({ type: "bearer" })).headers.authorization, "Bearer right");
  assert.equal((await at({ type: "header", name: "X-Api-Key" })).headers["x-api-key"], "right");
  assert((await at({ type: "query", name: "key" })).url.endsWith("notify=true&key=right"));

  const client = { type: "client", token_url: `${origin}/token`, client_id: "us" };
  const connection = await connect({ sign_in: client, secret: "right" });
  await tryIt(connection, TYPED);
  await tryIt(connection, TYPED);
  assert.equal(passes, 1, "the pass is used again");
  assert.equal(received.at(-1).headers.authorization, "Bearer pass-1");
  answers = [[401, {}]];
  assert.equal((await tryIt(connection, TYPED)).problem, null, "a new pass after one that ended");
  assert.equal(received.at(-1).headers.authorization, "Bearer pass-2");
  const refused = await tryIt(await connect({ sign_in: client, secret: "wrong" }), TYPED);
  assert.equal(refused.problem.code, "sign_in_failed");
});

test("the key stays with its address, and is asked for again elsewhere", async () => {
  const { id } = await connect({ sign_in: { type: "bearer" }, secret: "right" });
  const change = (json) => call(recruiter, `/automation-connections/${id}`, { method: "PUT", json });
  assert.equal((await change({ url: `${origin}/v2` })).status, 200);
  assert.equal((await change({ url: "https://example.com/v2" })).status, 400);
  assert.equal((await change({ sign_in: { type: "header", name: "X-Key" } })).status, 400);
  assert.equal((await change({ sign_in: { type: "none" } })).status, 200);
  assert.equal((await change({ sign_in: { type: "bearer" } })).status, 400);
});

test("what can't work is refused", async () => {
  const refused = async (more) => {
    const json = { integration: "own", name: "X", url: origin, ...more };
    assert.equal((await call(recruiter, "/automation-connections", { json })).status, 400, JSON.stringify(more));
  };
  const field = { in: "body", name: "a", label: "A" };
  const operation = (changes) => ({ operations: [{ ...HIRE, path: "/x", fields: [field], ...changes }] });
  await refused(operation({ method: "GET" }));
  await refused(operation({ path: "/x/{id}" }));
  await refused(operation({ path: "/x/../admin" }));
  await refused(operation({ path: "//evil.example?x" }));
  await refused(operation({ fields: [field, field] }));
  await refused(operation({ fields: [field, { ...field, name: "a.b" }] }));
  await refused(operation({ fields: [{ ...field, name: "__proto__.x" }] }));
  await refused(operation({ fields: [{ in: "header", name: "Host", value: "x" }] }));
  await refused(operation({ fields: [{ in: "header", name: "X-A" }] }));
  await refused({ integration: "slack", url: "https://hooks.slack.com/triggers/x" });
  await refused({ integration: undefined, url: "https://hooks.slack.com/services/T/B/x" });
});

test("an automation uses it, and later actions use its answer", async () => {
  const connection = await connect();
  const { values } = await get(recruiter, `/automation-connections/${connection.id}/suggest`, {
    json: { operation: "hire", module: "job" },
  });
  assert.equal(values["body.employee.title"], "{{job.title}}");
  const action = {
    kind: "call",
    connection_id: connection.id,
    operation: "hire",
    values: { "path.team": "Team A", ...values, "body.notes.0.text": "See {{record.link}}" },
    awaits_answer: true,
    keep: [{ key: "number", label: "Number", path: "data.id" }],
  };
  const { automation } = await get(recruiter, "/automations", {
    json: {
      name: "To payroll",
      event_type: "job.created",
      is_active: true,
      actions: [action, { kind: "notice", to: "me", title: "Got {{answer.number}}" }],
    },
  });
  const newJob = (title) =>
    get(recruiter, "/recruiter/jobs", {
      json: {
        title,
        description: "x",
        company_name: "Acme",
        location: "Pune",
        job_type: "full_time",
        status: "active",
      },
    });
  /** The finished run about a new job with this title. */
  const runOf = async (title) => {
    const job = await newJob(title);
    const { id } = await until(title, async () =>
      (await runsOf(recruiter, automation.id)).find(
        ({ event, status }) => event.record_id === job.id && !["waiting", "retrying"].includes(status),
      ),
    );
    return { job, ...(await get(recruiter, `/automation-runs/${id}`)).run };
  };
  const run = await runOf("Cook");
  assert.equal(run.status, "done", JSON.stringify(run));
  assert.equal(run.steps[1].request.title, "Got 77");
  assert.equal(run.steps[0].template, "Create an employee");
  const body = JSON.parse(received.at(-1).body);
  assert.equal(body.employee.title, "Cook");
  assert(body.notes[0].text.endsWith(`/dashboard/open/job/${run.job.id}`), body.notes[0].text);

  // It may have been created there, so it isn't sent again by itself.
  const count = received.length;
  answers = [[500, { error: "late" }]];
  const unsure = await runOf("Waiter");
  assert.deepEqual([unsure.status, unsure.steps[0].problem.code], ["failed", "maybe_arrived"]);
  assert.equal(received.length, count + 1);
  answers = [[503, {}]];
  assert.equal((await runOf("Baker")).status, "done", "refused for now, so it is tried again");

  const change = (json) => call(recruiter, `/automation-connections/${connection.id}`, { method: "PUT", json });
  assert.equal((await change({ operations: [] })).status, 409);
  assert.equal((await call(recruiter, `/automation-connections/${connection.id}`, { method: "DELETE" })).status, 409);
  const { integrations } = await get(recruiter, "/integrations");
  const card = integrations.find(({ key }) => key === `own:${connection.id}`);
  assert.deepEqual([card.name, card.accounts[0].worked, card.accounts[0].failed], ["Payroll", 2, 1]);
  assert.equal(card.accounts[0].used_by[0].name, "To payroll");
});

test("a webhook and a call each need their own kind of system", async () => {
  const chat = await get(recruiter, "/automation-connections", {
    json: { integration: "slack", name: "Team", url: "https://hooks.slack.com/services/T/B/x" },
  });
  const save = (action) =>
    call(recruiter, "/automations", { json: { name: "A", event_type: "job.created", actions: [action] } });
  const { id } = chat.connection;
  assert.equal(chat.connection.takes_events, false);
  assert.equal((await save({ kind: "webhook", connection_id: id })).status, 400);
  const post = { kind: "call", connection_id: id, operation: "post", values: {} };
  assert.equal((await save(post)).status, 400, "the message is empty");
  assert.equal((await save({ ...post, values: { message: "Hello {{job.title}}" } })).status, 201);
  const stranger = await newAccount("recruiter");
  assert.equal(
    (await call(stranger.token, `/automation-connections/${id}/test`, { json: { operation: "post" } })).status,
    403,
  );
});

test("the secret address of a chat is never shown again, and an approval reads as people wrote it", async () => {
  const { connection } = await get(recruiter, "/automation-connections", {
    json: { integration: "slack", name: "Hiring", url: "https://hooks.slack.com/services/T0/B0/verysecret" },
  });
  const action = {
    kind: "call",
    connection_id: connection.id,
    operation: "post",
    approve: true,
    values: { message: "R&D wants <{{job.title}}>" },
  };
  const { automation } = await get(recruiter, "/automations", {
    json: { name: "Tell the team", event_type: "job.created", is_active: true, actions: [action] },
  });
  await get(recruiter, "/recruiter/jobs", {
    json: {
      title: "Planner",
      description: "x",
      company_name: "Acme",
      location: "Pune",
      job_type: "full_time",
      status: "active",
    },
  });
  const { id } = await until("an approval", async () =>
    (await runsOf(recruiter, automation.id)).find(({ status }) => status === "to_approve"),
  );
  const { run } = await get(recruiter, `/automation-runs/${id}`);
  const { request } = run.steps[0];
  assert.equal(request.url, "https://hooks.slack.com/…");
  assert.ok(!JSON.stringify(run).includes("verysecret"));
  assert.equal(request.places[0].value, "R&D wants <Planner>");
  assert.equal(JSON.parse(request.body).text, "R&amp;D wants &lt;Planner&gt;");
});
