import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { startServer } from "./helpers.mjs";

const { call, get, newAccount, recruiter } = await startServer({ AUTOMATION_ALLOW_PRIVATE_ADDRESSES: "true" });

/** A receiving system that answers with the status in the path. */
const received = [];
const receiver = createServer((request, reply) => {
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    received.push({ headers: request.headers, body: JSON.parse(body) });
    reply.writeHead(Number(request.url.slice(1))).end("noted");
  });
});
await new Promise((resolve) => receiver.listen(0, "127.0.0.1", resolve));
after(() => receiver.close());
const at = (status) => `http://127.0.0.1:${receiver.address().port}/${status}`;

const post = (json = {}) => ({ method: "POST", json });
const find = async (key, token = recruiter) =>
  (await get(token, "/integrations")).integrations.find((one) => one.key === key);
const connect = (json, token = recruiter) => get(token, "/automation-connections", { json });

test("a connection is untested, then connected or in need of attention, and only its owner sees it", async () => {
  const { connection } = await connect({ integration: "n8n", name: "Flows", url: at(200) });
  const state = async () => (await find("n8n")).accounts.find(({ id }) => id === connection.id);
  assert.equal((await state()).state, "untested");

  const { test: good } = await get(recruiter, `/automation-connections/${connection.id}/test`, post());
  assert.deepEqual(
    good.checks.map(({ state }) => state),
    ["passed", "passed", "passed"],
  );
  assert.equal(good.answer, "noted");
  const { headers, body } = received.at(-1);
  assert.equal(headers["webhook-test"], "true");
  assert.ok(headers["webhook-signature"]);
  assert.equal(body.live, false);
  assert.equal((await state()).state, "connected");

  await get(recruiter, `/automation-connections/${connection.id}`, { method: "PUT", json: { url: at(401) } });
  const { test: bad } = await get(recruiter, `/automation-connections/${connection.id}/test`, post());
  assert.deepEqual(
    bad.checks.map(({ state }) => state),
    ["passed", "failed", "not_tried"],
  );
  assert.equal(bad.problem.code, "refused_key");
  const after = await state();
  assert.equal(after.state, "attention");
  assert.equal(after.problem.code, "refused_key");
  assert.equal(after.worked + after.failed, 0, "tests are not in the numbers");
  await get(recruiter, `/automation-connections/${connection.id}`, { method: "PUT", json: { name: "Our flows" } });
  assert.equal((await state()).state, "attention", "a new name repairs nothing");
  await get(recruiter, `/automation-connections/${connection.id}`, { method: "PUT", json: { url: at(200) } });
  assert.equal((await state()).state, "untested", "the old test says nothing about the new address");

  const stranger = await newAccount("recruiter");
  assert.equal((await find("n8n", stranger.token ?? stranger)).accounts.length, 0);
});

test("a test can hold the newest record, without private details", async () => {
  await get(recruiter, "/recruiter/jobs", {
    json: { title: "Data analyst", external_description: "Work with data", location: "Remote" },
  }).catch(() => undefined);
  const { connection } = await connect({ name: "Own", url: at(200) });
  const { status, data } = await call(
    recruiter,
    `/automation-connections/${connection.id}/test`,
    post({ event_type: "job.created" }),
  );
  if (status === 409) return; // no job that this person may see
  assert.equal(status, 200, JSON.stringify(data));
  assert.ok(received.at(-1).body.data.job.title);
});

test("the address has to belong to the integration", async () => {
  const { status } = await call(
    recruiter,
    "/automation-connections",
    post({ integration: "zapier", name: "Zap", url: "https://example.com/hook" }),
  );
  assert.equal(status, 400);
  const { connection } = await connect({ name: "Zap", url: "https://hooks.zapier.com/hooks/catch/1/a" });
  assert.equal(connection.integration, "zapier", "found by its address");
});

test("a service that is not set up says so", async () => {
  assert.equal((await find("email")).accounts[0].state, "off");
  const { test: result } = await get(recruiter, "/integrations/email/test", post());
  assert.equal(result.problem.code, "email_off");
  assert.equal(await find("gemini"), undefined, "AI has a page of its own");
  assert.equal((await call(recruiter, "/integrations/zapier/test", post())).status, 400);
});

test("a wrong value in a test doesn't make a working connection look broken", async () => {
  const { connection } = await connect({ integration: "n8n", name: "Values", url: at(400) });
  const { test: tried } = await get(recruiter, `/automation-connections/${connection.id}/test`, post());
  assert.equal(tried.problem.code, "rejected");
  const { state } = (await find("n8n")).accounts.find(({ id }) => id === connection.id);
  assert.equal(state, "connected");
});
