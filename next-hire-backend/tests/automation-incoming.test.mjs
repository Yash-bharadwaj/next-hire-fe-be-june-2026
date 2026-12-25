import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { startServer } from "./helpers.mjs";

/** Data that other systems send here by themselves, receivers that break, and the clock. */
const CLOCK_KEY = "only-for-tests";
const { origin, call, get, log, newAccount, runSql, runsOf, recruiter, candidate } = await startServer({
  AUTOMATION_ALLOW_PRIVATE_ADDRESSES: "true",
  AUTOMATION_RETRY_MS: "50",
  AUTOMATION_CLOCK_KEY: CLOCK_KEY,
});
const stranger = await newAccount("recruiter");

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

const THEIR_JOB = { ref: "A-1", name: "Cook", text: "Cooking", firm: "Acme", city: "Pune", kind: "FT" };
const newMapping = async (token = recruiter) => {
  const { theirs } = await get(token, "/automation-templates/read-file", {
    json: { kind: "import", module: "job", text: JSON.stringify(THEIR_JOB) },
  });
  const fields = { title: "name", description: "text", company_name: "firm", location: "city", job_type: "kind" };
  const content = {
    theirs,
    key: "ref",
    fields: Object.entries(fields).map(([name, path]) => ({ name, text: `{{${path}}}` })),
  };
  const { template } = await get(token, "/automation-templates", {
    json: { kind: "import", module: "job", name: "Feed", content },
  });
  return template;
};
const open = async ({ id }, is_active = true, token = recruiter) =>
  (await get(token, `/automation-templates/${id}/incoming`, put({ is_active }))).address;
const send = async (url, data, headers = {}) => {
  const reply = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof data === "string" ? data : JSON.stringify(data),
  });
  return { status: reply.status, ...(await reply.json()) };
};

test("another system adds and changes jobs by itself", async () => {
  const mapping = await newMapping();
  const path = `/automation-templates/${mapping.id}/incoming`;
  assert.equal((await get(recruiter, path)).address, null);
  const { url } = await open(mapping);
  assert(url.startsWith(`${origin}/api/v1/incoming/`), url);

  const { automation } = await get(recruiter, "/automations", {
    json: {
      name: "New from the feed",
      event_type: "job.created",
      is_active: true,
      actions: [{ kind: "notice", to: "me", title: "New: {{job.title}}" }],
    },
  });
  const first = await send(url, THEIR_JOB);
  assert.deepEqual([first.status, first.data], [200, { added: 1, updated: 0, unchanged: 0, problems: [] }]);
  // An automation notices it, as if someone had added the job.
  const run = await until("the notice", async () => (await runsOf(recruiter, automation.id))[0]);
  assert.equal(run.event.source, "incoming");

  const again = await send(url, [THEIR_JOB, { ...THEIR_JOB, ref: "A-2", name: "" }]);
  assert.deepEqual([again.data.added, again.data.unchanged], [0, 1]);
  assert.equal(again.data.problems[0].record, 2);
  assert.equal((await send(url, { ...THEIR_JOB, name: "Chef" })).data.updated, 1);
  const { rows } = { rows: (await get(recruiter, "/recruiter/jobs?search=Chef")).jobs };
  assert.equal(rows.length, 1);

  const { messages } = (await get(recruiter, path)).address;
  assert.deepEqual(
    messages.map(({ added, updated, unchanged }) => [added, updated, unchanged]),
    [
      [0, 1, 0],
      [0, 0, 1],
      [1, 0, 0],
    ],
  );
});

test("the same message counts once", async () => {
  const { url } = await open(await newMapping());
  const headers = { "webhook-id": "msg-1" };
  const [one, other] = [await send(url, THEIR_JOB, headers), await send(url, THEIR_JOB, headers)];
  assert.deepEqual(other, one);
  assert.equal((await send(url, THEIR_JOB, { "webhook-id": "msg-2" })).data.unchanged, 1);
});

test("what can't be used is said, and an address can be closed", async () => {
  const mapping = await newMapping();
  const { url } = await open(mapping);
  const empty = await send(url, []);
  assert.deepEqual([empty.status, empty.data.problems[0].text], [422, "There are no records in this file"]);
  assert.equal((await send(url, "{ no")).status, 400);
  assert.equal((await send(url, { ref: 1 })).status, 422);
  assert.equal((await send(url, { ref: 1 }, { "webhook-test": "true" })).status, 200, "only a test");

  await open(mapping, false);
  assert.equal((await send(url, THEIR_JOB)).status, 403);
  assert.equal((await open(mapping)).url, url, "turning it off and on keeps the address");
  const { address } = await get(recruiter, `/automation-templates/${mapping.id}/incoming/key`, post);
  assert.equal((await send(url, THEIR_JOB)).status, 404);
  assert.equal((await send(address.url, THEIR_JOB)).status, 200);
  assert.equal((await call(stranger.token, `/automation-templates/${mapping.id}/incoming`)).status, 403);

  await get(recruiter, `/automation-templates/${mapping.id}`, { method: "DELETE" });
  assert.equal((await send(address.url, THEIR_JOB)).status, 404);
});

test("an address of someone who left takes nothing in", async () => {
  const { url } = await open(await newMapping(stranger.token), true, stranger.token);
  await runSql("UPDATE users SET status = 'suspended' WHERE id = ?", [stranger.user.id]);
  assert.equal((await send(url, THEIR_JOB)).status, 403);
});

test("a broken connection pauses, and sends what waited once it is back", async () => {
  let status = 401;
  const received = [];
  const receiver = createServer((request, reply) => {
    received.push(request.headers["webhook-id"]);
    request.resume().on("end", () => reply.writeHead(status).end("x"));
  });
  await new Promise((resolve) => receiver.listen(0, "127.0.0.1", resolve));
  after(() => receiver.close());
  const { connection } = await get(recruiter, "/automation-connections", {
    json: { name: "Payroll", url: `http://127.0.0.1:${receiver.address().port}/hook` },
  });
  const { automation } = await get(recruiter, "/automations", {
    json: {
      name: "To payroll",
      event_type: "ticket.created",
      is_active: true,
      actions: [{ kind: "webhook", connection_id: connection.id }],
    },
  });
  const runs = () => runsOf(recruiter, automation.id);
  const known = async () =>
    (await get(recruiter, "/automation-connections")).connections.find((c) => c.id === connection.id);
  const newTicket = (title) => get(recruiter, "/tickets", { json: { title, description: "x", category: "Other" } });
  const tickets = async (count, status) => {
    for (let index = 0; index < count; index++) await newTicket(`T${index}`);
    await until(
      `${count} ${status}`,
      async () => (await runs()).filter((run) => run.status === status).length >= count,
    );
  };

  // A refusal of the data says nothing about the connection.
  status = 400;
  await tickets(1, "failed");
  assert.equal((await known()).failures, 0);
  status = 401;
  await tickets(5, "failed");
  const paused = await until("a pause", async () => ((await known()).paused_at ? known() : undefined));
  assert.equal(paused.paused_by.code, "refused_key");
  const { activities } = await get(recruiter, "/dashboard/activity?limit=50");
  assert.equal(activities.filter(({ action }) => action === 'Paused: the connection "Payroll"').length, 1);

  received.length = 0;
  await newTicket("While paused");
  const waiting = await until("a run that waits", async () => (await runs()).find((run) => run.status === "waiting"));
  const { run } = await until("the reason", async () => {
    const reply = await get(recruiter, `/automation-runs/${waiting.id}`);
    return reply.run.steps[0].problem && reply;
  });
  assert.equal(run.steps[0].problem.code, "paused");
  assert.equal(received.length, 0);

  status = 200;
  const { body } = await call(recruiter, `/automation-connections/${connection.id}/resume`, post);
  assert.equal(body.message, "Turned on again. The message that waited is sent now.");
  await until("the message", () => received.length === 1);
  const repaired = await known();
  assert.deepEqual([repaired.paused_at, repaired.paused_by, repaired.failures], [null, null, 0]);
});

test("the clock only answers to its key", async () => {
  const tick = async (key) =>
    (await fetch(`${origin}/api/v1/automation-clock`, { method: "POST", headers: key && { "x-clock-key": key } }))
      .status;
  assert.deepEqual([await tick(), await tick("wrong-for-tests"), await tick(CLOCK_KEY)], [404, 404, 200]);
});

test("the log never holds the secret end of an address", async () => {
  const key = "a-secret-key-for-tests";
  // Also when it is written in another way.
  const refused = [
    ["incoming", "{ no json"],
    ["incoming", "{}"],
    ["Incoming/", "{}"],
  ].map(([path, body]) =>
    fetch(`${origin}/api/v1/${path}/${key}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }).then(({ status }) => status),
  );
  assert.deepEqual(await Promise.all(refused), [400, 404, 404]);
  await until("the log", () => log().includes("404 POST /api/v1/Incoming//…"));
  assert(!log().includes(key));
});
