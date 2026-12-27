import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { startServer } from "./helpers.mjs";

const { call, get, newAccount, runSql, runsOf, recruiter, candidate } = await startServer({
  AUTOMATION_ALLOW_PRIVATE_ADDRESSES: "true",
  AUTOMATION_RETRY_MS: "50,50",
});
const stranger = await newAccount("recruiter");

/** A receiving system. It answers what a test tells it to, by the path it is called on. */
const received = [];
const answers = {};
const receiver = createServer((request, reply) => {
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    const calls = received.filter(({ path }) => path === request.url).length;
    received.push({ path: request.url, headers: request.headers, body });
    const { status = 200, text = "ok", headers = {} } = answers[request.url]?.(calls) ?? {};
    reply.writeHead(status, headers).end(text);
  });
});
await new Promise((resolve) => receiver.listen(0, "127.0.0.1", resolve));
after(() => receiver.close());
const at = (path) => `http://127.0.0.1:${receiver.address().port}${path}`;

const until = async (what, check) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`waited too long: ${what}`);
};

const put = (json) => ({ method: "PUT", json });
const post = { method: "POST" };
let count = 0;

const newConnection = async (path, more = {}, token = recruiter) =>
  get(token, "/automation-connections", { json: { name: `To ${path}`, url: at(path), ...more } });

/** An automation that is switched on and sends to a path of its own. */
const automate = async (event_type, { path = `/hook${++count}`, token = recruiter, include, ...more } = {}) => {
  const { connection, signing_secret } = await newConnection(path, {}, token);
  const { automation } = await get(token, "/automations", {
    json: {
      name: `Automation ${path}`,
      event_type,
      is_active: true,
      actions: [{ kind: "webhook", connection_id: connection.id, include }],
      ...more,
    },
  });
  const runs = () => runsOf(token, automation.id);
  return {
    automation,
    connection,
    signing_secret,
    runs,
    sent: () =>
      received
        .filter((message) => message.path === path)
        .map((message) => ({ ...message, data: JSON.parse(message.body) })),
    /** The newest run once it has this status, with all its details. */
    run: (status) =>
      until(`${event_type} ${status}`, async () => {
        const [run] = await runs();
        return run?.status === status && (await get(token, `/automation-runs/${run.id}`)).run;
      }),
  };
};

const newJob = (more = {}) =>
  get(recruiter, "/recruiter/jobs", {
    json: {
      title: "Data analyst",
      description: "Text",
      company_name: "Acme",
      location: "Pune",
      job_type: "full_time",
      status: "draft",
      bill_rate_max: 987654,
      ...more,
    },
  });
const changeJob = (id, values) => get(recruiter, `/recruiter/jobs/${id}`, put(values));

/** Long enough for anything that shouldn't happen to have happened. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 600));

test("a change starts the automations for it, with a signed message", async () => {
  const published = await automate("job.published");
  const changed = await automate("job.changed");
  const created = await automate("job.created");
  const job = await newJob();
  await changeJob(job.id, { status: "active", priority: "high" });

  const run = await published.run("done");
  await changed.run("done");
  await created.run("done");
  assert.equal(published.sent().length, 1);
  const [{ headers, body, data }] = published.sent();
  assert.equal(data.type, "job.published");
  assert.equal(data.data.job.title, "Data analyst");
  assert.deepEqual(data.data.changes.status, { from: "draft", to: "active" });
  assert(!body.includes("987654"), "what the agency bills stays inside");

  const key = Buffer.from(published.signing_secret.replace("whsec_", ""), "base64");
  const signed = `${headers["webhook-id"]}.${headers["webhook-timestamp"]}.${body}`;
  assert.equal(headers["webhook-signature"], `v1,${createHmac("sha256", key).update(signed).digest("base64")}`);
  assert.equal(run.steps[0].id, headers["webhook-id"]);
  assert.equal(run.steps[0].attempts[0].status, 200);
  assert.equal(run.record_label, "Data analyst");
});

test("a save that changes nothing is no event, and one that fails leaves none", async () => {
  const job = await newJob();
  const { runs } = await automate("job.changed");
  await changeJob(job.id, { title: "Data analyst" });
  await changeJob(job.id, { salary_max: 100 });
  const refused = await call(recruiter, `/recruiter/jobs/${job.id}`, put({ location: "Delhi", title: null }));
  assert(refused.status >= 400);
  await until("the real change", async () => (await runs()).length > 0);
  await settle();
  assert.equal((await runs()).length, 1);
});

test('a job in "Hyderabad, Telangana, India" is in Hyderabad', async () => {
  const where = (operator, value) =>
    automate("submission.created", { conditions: [{ field: "job.location", operator, value }] });
  const met = await Promise.all([
    where("is", "Hyderabad"),
    where("is", "hyderabad, india"),
    where("is", "Hyderabad, Telangana, India"),
    where("is_not", "Pune"),
  ]);
  // Only whole names count: this is no other place that starts the same way.
  const unmet = await Promise.all([where("is", "Hyder"), where("is", "Pune, India"), where("is_not", "Hyderabad")]);
  const job = await newJob({ status: "active", location: "Hyderabad, Telangana, India" });
  await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} });
  await Promise.all([...met.map(({ run }) => run("done")), ...unmet.map(({ run }) => run("not_met"))]);
});

test("conditions decide, also on what a record belongs to, and a run shows why it stopped", async () => {
  const high = { field: "job.priority", operator: "is", value: "high" };
  const pune = { field: "job.location", operator: "contains", value: "pune" };
  const only = await automate("submission.created", { conditions: [high, pune] });
  const either = await automate("submission.created", { conditions: [high, pune], match: "any" });
  const job = await newJob({ status: "active", priority: "low" });
  await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} });

  const stopped = await only.run("not_met");
  assert.deepEqual(
    stopped.checks.map(({ actual, met }) => [actual, met]),
    [
      ["low", false],
      ["Pune", true],
    ],
  );
  await either.run("done");
  assert.equal(only.sent().length, 0);
  const { submission, candidate: person, job: about } = either.sent()[0].data.data;
  assert(submission.id && person.first_name && about.title === "Data analyst");
});

test("private details are only sent when they are asked for", async () => {
  await get(candidate, "/candidate/profile", put({ phone: "+911234567890" }));
  const plain = await automate("submission.created");
  const more = await automate("submission.created", { include: ["candidate.phone"] });
  const job = await newJob({ status: "active" });
  await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} });
  await plain.run("done");
  await more.run("done");
  assert(!("phone" in plain.sent()[0].data.data.candidate));
  assert.equal(more.sent()[0].data.data.candidate.phone, "+911234567890");
});

test("an automation gets only the records its owner may see", async () => {
  const theirs = await automate("job.created", { token: stranger.token });
  const deleted = await automate("job.deleted", { token: stranger.token });
  const mine = await automate("job.deleted");
  const job = await newJob();
  await get(recruiter, `/jobs/${job.id}`, { method: "DELETE" });
  await mine.run("done");
  await settle();
  assert.deepEqual([await theirs.runs(), await deleted.runs()], [[], []]);
  assert.equal(mine.sent()[0].data.data.job.title, "Data analyst");
});

test("access that ends stops what was still waiting", async () => {
  const job = await newJob({ account_manager_id: stranger.user.id });
  answers["/lost"] = (calls) => ({ status: calls === 0 ? 503 : 200 });
  const theirs = await automate("job.changed", { token: stranger.token, path: "/lost" });
  await runSql("UPDATE automation_connections SET url = ? WHERE id = ?", [at("/lost"), theirs.connection.id]);
  await changeJob(job.id, { priority: "high" });
  await until("the first attempt", () => theirs.sent().length === 1);
  await runSql("UPDATE jobs SET account_manager_id = NULL WHERE id = ?", [job.id]);
  const run = await until("an end", async () => {
    const [last] = await theirs.runs();
    return ["failed", "done"].includes(last?.status) && last;
  });
  // The retry may just have been under way. If not, it was refused.
  if (run.status === "failed") assert.equal(theirs.sent().length, 1);
});

test("a problem that can pass is tried again, with the same message", async () => {
  answers["/busy"] = (calls) => ({ status: calls < 2 ? 503 : 200 });
  const busy = await automate("job.created", { path: "/busy" });
  await newJob();
  const run = await busy.run("done");
  assert.deepEqual(
    run.steps[0].attempts.map(({ status }) => status),
    [503, 503, 200],
  );
  const ids = busy.sent().map(({ headers, body }) => headers["webhook-id"] + body);
  assert.equal(new Set(ids).size, 1);
});

test("after the last attempt it says what is wrong, and Retry sends it again", async () => {
  let isDown = true;
  answers["/down"] = () => ({ status: isDown ? 500 : 200, text: "broken" });
  const down = await automate("job.created", { path: "/down" });
  await newJob();
  const failed = await down.run("failed");
  const { activities } = await get(recruiter, "/dashboard/activity?limit=50");
  assert(activities.some(({ run_id }) => run_id === failed.id));
  const { activities: others } = await get(stranger.token, "/dashboard/activity?limit=50");
  assert(!others.some(({ run_id }) => run_id === failed.id));
  assert.equal(failed.steps[0].attempts.length, 3);
  assert.equal(failed.steps[0].problem.code, "server_error");
  assert(failed.steps[0].problem.title && failed.steps[0].problem.advice);
  assert.equal(failed.steps[0].attempts[0].answer, "broken");
  assert.equal((await get(recruiter, `/automations/${down.automation.id}`)).automation.results.failed, 1);

  isDown = false;
  await get(recruiter, `/automation-runs/${failed.id}/retry`, post);
  assert.equal((await down.run("done")).steps[0].attempts.length, 4);
  assert.equal((await call(recruiter, `/automation-runs/${failed.id}/retry`, post)).status, 409);
});

test("a problem that needs a person is not tried again", async () => {
  const expected = { 401: "refused_key", 404: "not_found", 410: "gone", 422: "rejected", 302: "moved" };
  const all = await Promise.all(
    Object.entries(expected).map(async ([status, code]) => {
      const path = `/answers${status}`;
      answers[path] = () => ({ status: Number(status), headers: { location: at("/elsewhere") } });
      return { code, automation: await automate("job.created", { path }) };
    }),
  );
  await newJob();
  for (const { code, automation } of all) {
    const { steps } = await automation.run("failed");
    assert.equal(steps[0].problem.code, code);
    assert.equal(steps[0].attempts.length, 1);
  }
  assert.equal(received.filter(({ path }) => path === "/elsewhere").length, 0);
});

test("one that is off does nothing, and turning it on doesn't bring back the past", async () => {
  const off = await automate("job.created", { is_active: false });
  await newJob({ title: "Before" });
  await settle();
  const { automation } = await get(recruiter, `/automations/${off.automation.id}`, put({ is_active: true }));
  assert.equal(automation.is_active, true);
  await newJob({ title: "After" });
  await off.run("done");
  await settle();
  assert.deepEqual(
    off.sent().map(({ data }) => data.data.job.title),
    ["After"],
  );
});

test("people can define an event of their own", async () => {
  const own = (json, token = recruiter) => get(token, "/automation-event-types", { json });
  const urgent = await own({
    name: "Job gets urgent",
    module: "job",
    field: "priority",
    from_value: "low",
    to_value: "high",
  });
  const theirs = await own({ name: "Theirs", module: "job", field: "priority" }, stranger.token);
  const { events } = await get(recruiter, "/automations/catalogue");
  assert(events.some(({ label }) => label === "Job gets urgent") && !events.some(({ label }) => label === "Theirs"));

  const automation = await automate(`custom:${urgent.eventType.id}`);
  const [slow, fast] = [await newJob({ priority: "medium" }), await newJob({ priority: "low" })];
  await changeJob(slow.id, { priority: "high" });
  await changeJob(fast.id, { priority: "high" });
  const run = await automation.run("done");
  await settle();
  assert.deepEqual([run.record_id, run.event_label, automation.sent().length], [fast.id, "Job gets urgent", 1]);

  const { connection } = automation;
  const foreign = {
    name: "A",
    event_type: `custom:${theirs.eventType.id}`,
    actions: [{ kind: "webhook", connection_id: connection.id }],
  };
  assert.equal((await call(recruiter, "/automations", { json: foreign })).status, 400);
  const remove = { method: "DELETE" };
  assert.equal((await call(recruiter, `/automation-event-types/${urgent.eventType.id}`, remove)).status, 409);
  for (const json of [
    { name: "A", module: "job", field: "bill_rate_max" },
    { name: "A", module: "user", field: "status" },
    { name: "A", module: "job", field: "priority", to_value: "purple" },
  ]) {
    assert.equal((await call(recruiter, "/automation-event-types", { json })).status, 400);
  }
});

test("a test sends a real record at once and says that it is a test", async () => {
  const offers = await automate("job.closed", { is_active: false });
  const { run } = await get(recruiter, `/automations/${offers.automation.id}/test`, post);
  assert.equal(run.status, "done");
  assert.equal(run.is_test, true);
  const [{ data }] = offers.sent();
  assert.equal(data.live, false);
  assert.equal(data.data.job.status, "closed");
  assert.equal((await get(recruiter, `/automations/${offers.automation.id}`)).automation.last_run, null);
});

test("secrets are stored unreadable and never sent back", async () => {
  const key = { sign_in: { type: "header", name: "Authorization" }, secret: "Bearer KEEP-THIS" };
  const { connection, signing_secret } = await newConnection("/secret", key);
  const list = await call(recruiter, "/automation-connections");
  assert(!list.text.includes("KEEP-THIS") && !list.text.includes(signing_secret));
  assert(!JSON.stringify(connection).includes("KEEP-THIS"));
  const { automation } = await get(recruiter, "/automations", {
    json: { name: "Secret", event_type: "job.created", actions: [{ kind: "webhook", connection_id: connection.id }] },
  });
  await get(recruiter, `/automations/${automation.id}/test`, post);
  assert.equal(received.find(({ path }) => path === "/secret").headers.authorization, "Bearer KEEP-THIS");

  // Whoever gets hold of an open screen can't have the key sent to another place.
  const away = await call(recruiter, `/automation-connections/${connection.id}`, put({ url: "http://localhost:1/" }));
  assert.equal(away.status, 400);
  const inUse = await call(recruiter, `/automation-connections/${connection.id}`, { method: "DELETE" });
  assert.equal(inUse.status, 409);
});

test("what doesn't make sense is refused", async () => {
  const { connection } = await newConnection("/x");
  const theirs = (await newConnection("/y", {}, stranger.token)).connection;
  const good = { name: "A", event_type: "job.created", actions: [{ kind: "webhook", connection_id: connection.id }] };
  const refused = [
    { ...good, name: " " },
    { ...good, event_type: "job.exploded" },
    { ...good, actions: [] },
    { ...good, actions: [{ kind: "webhook", connection_id: theirs.id }] },
    { ...good, actions: [{ kind: "webhook", connection_id: connection.id, include: ["job.bill_rate_max"] }] },
    { ...good, conditions: [{ field: "job.bill_rate_max", operator: "is", value: 1 }] },
    { ...good, conditions: [{ field: "candidate.skills", operator: "contains", value: "x" }] },
    { ...good, conditions: [{ field: "job.priority", operator: "more_than", value: 1 }] },
    { ...good, conditions: [{ field: "job.priority", operator: "is", value: "purple" }] },
    { ...good, conditions: [{ field: "job.priority", operator: "constructor", value: "high" }] },
  ];
  for (const json of refused)
    assert.equal((await call(recruiter, "/automations", { json })).status, 400, JSON.stringify(json));
  assert.equal((await call(recruiter, "/automations", { json: good })).status, 201);
});

test("deleting a candidate removes what automations kept about them", async () => {
  const added = await automate("candidate.created");
  const { candidate: person } = await get(recruiter, "/candidate-search", {
    json: { email: `gone${Date.now()}@example.com`, first_name: "Gone", last_name: "Person" },
  });
  await added.run("done");
  await get(recruiter, `/candidate-search/${person.id}`, { method: "DELETE" });
  assert.deepEqual(await added.runs(), []);
});

test("the list of events searches, filters and offers its filters", async () => {
  const list = (query) => get(recruiter, `/automation-events?${query}`);
  const filtered = (filters) => `filters=${encodeURIComponent(JSON.stringify(filters))}`;
  const { automationEvents: failed } = await list(filtered({ status: ["failed"] }));
  assert(failed.length > 0 && failed.every(({ status }) => status === "failed"));
  const { automationEvents: unused } = await list(filtered({ status: ["unused"] }));
  assert(unused.length > 0 && unused.every(({ runs }) => runs.length === 0));
  const { options } = await list("facet=status");
  assert(options.map(({ value }) => value).includes("unused"));
  const { options: types } = await list("facet=event_type");
  assert(types.some(({ value, label }) => value === "job.created" && label === "Job Created"));
  assert.deepEqual((await list("search=nothinglikethis")).automationEvents, []);
  const [{ number }] = failed;
  assert((await list(`search=%23${number}`)).automationEvents.some((event) => event.number === number));
});
