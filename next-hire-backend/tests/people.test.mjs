import assert from "node:assert/strict";
import { test } from "node:test";
import { startServer } from "./helpers.mjs";

const {
  call,
  get,
  newAccount,
  runSql,
  recruiter: owner,
  candidate,
  vendor,
} = await startServer({ AI_RATE_LIMIT_MAX: "5" });
const { token: colleague, user: colleagueUser } = await newAccount("recruiter");
const { token: other } = await newAccount("recruiter");
const { token: stranger, user: strangerUser } = await newAccount("candidate");
const { token: otherVendor } = await newAccount("vendor");

const put = (json) => ({ method: "PUT", json });
const DELETE = { method: "DELETE" };
const statusOf = async (...request) => (await call(...request)).status;

test("the to-dos of a client are for everyone who looks after it", async () => {
  const { businessPartner: client } = await get(owner, "/business-partners", {
    json: { name: "Acme", assigned_to: colleagueUser.id },
  });
  const task = await get(owner, "/recruiter/tasks", { json: { title: "Call", business_partner_id: client.id } });
  const path = `/recruiter/tasks/${task.id}`;
  await get(colleague, path, put({ title: "Call back" }));
  await get(colleague, `${path}/status`, put({ status: "completed" }));
  for (const token of [other, candidate, vendor]) assert.equal(await statusOf(token, path, put({ title: "No" })), 403);
  await get(colleague, path, DELETE);
});

test("a ticket is for its reporter and assignee, and for every recruiter until it is taken on", async () => {
  const json = { title: "Can't sign in", description: "Help", category: "Bug" };
  const { ticket } = await get(stranger, "/tickets", { json });
  const path = `/tickets/${ticket.id}`;
  const sees = async (token) => (await get(token, "/tickets")).tickets.some(({ id }) => id === ticket.id);

  for (const token of [stranger, owner, colleague, other]) assert(await sees(token));
  for (const token of [candidate, vendor]) assert(!(await sees(token)));
  assert.equal(await statusOf(other, path, DELETE), 403);

  assert.equal(await statusOf(owner, path, put({ assignee_id: strangerUser.id })), 400);
  await get(owner, path, put({ assignee_id: colleagueUser.id }));
  for (const token of [stranger, colleague]) assert(await sees(token));
  for (const token of [owner, other]) {
    assert(!(await sees(token)));
    assert.equal(await statusOf(token, path, put({ title: "Mine" })), 403);
  }
  assert.equal(await statusOf(stranger, path, put({ title: "Mine" })), 403);
  await get(colleague, path, DELETE);
});

test("only who added a candidate can delete them, and not once they use the account", async () => {
  const add = async (first_name) =>
    (
      await get(owner, "/candidate-search", {
        json: { email: `${first_name}@example.com`, first_name, last_name: "Tester" },
      })
    ).candidate;
  const added = await add("gone");
  const path = `/candidate-search/${added.id}`;
  for (const token of [colleague, candidate, vendor]) assert.equal(await statusOf(token, path, DELETE), 403);

  // Left over from before accounts were told apart: they can't stop the removal.
  const now = new Date().toISOString();
  await runSql(
    `INSERT INTO tickets (id, ticket_number, title, description, category, priority, status, reporter_id, created_at, updated_at)
     VALUES ('11111111-1111-4111-8111-111111111111', 'T-X', 't', 'd', 'Bug', 'low', 'open', ?, ?, ?)`,
    [added.user_id, now, now],
  );
  await get(owner, path, DELETE);
  assert.equal(await statusOf(owner, path), 404);

  const active = await add("active");
  await runSql("UPDATE users SET last_login_at = ? WHERE id = ?", [now, active.user_id]);
  assert.equal(await statusOf(owner, `/candidate-search/${active.id}`, DELETE), 409);

  const { candidates } = await get(owner, "/candidate-search/search?limit=100");
  const own = candidates.find(({ user_id, user }) => (user_id ?? user?.id) === strangerUser.id);
  assert.equal(await statusOf(owner, `/candidate-search/${own.id}`, DELETE), 403);
});

test("a vendor's pool, a calendar, skills and experience are only for their owner", async () => {
  const { candidate_id } = await get(vendor, "/vendor/candidates", {
    json: { email: "pool@example.com", first_name: "Pool", last_name: "Person" },
  });
  const { event } = await get(candidate, "/calendar-events", {
    json: { title: "Prepare", date: "2030-01-01", start_time: "09:00", end_time: "10:00" },
  });
  const { skill } = await get(candidate, "/skills", { json: { skill_name: "Go" } });
  const { experience } = await get(candidate, "/experience", {
    json: { job_title: "Developer", company_name: "Acme", start_date: "2020-01-01" },
  });
  for (const [path, mine, theirs, json] of [
    [`/vendor/candidates/${candidate_id}`, vendor, [otherVendor, owner], { first_name: "Pat" }],
    [`/calendar-events/${event.id}`, candidate, [stranger, owner, vendor], { title: "Rest" }],
    [`/skills/${skill.id}`, candidate, [stranger, owner], { skill_name: "Rust" }],
    [`/experience/${experience.id}`, candidate, [stranger, owner], { job_title: "Lead" }],
  ]) {
    for (const token of theirs) {
      assert.equal(await statusOf(token, path, put(json)), 403, path);
      assert.equal(await statusOf(token, path, DELETE), 403, path);
    }
    await get(mine, path, put(json));
    await get(mine, path, DELETE);
    assert.equal(await statusOf(mine, path, DELETE), 404, path);
  }
});

test("every recruiter has a pay rate prompt of their own", async () => {
  const path = "/recruiter/settings/pay-rate-prompt";
  const before = (await get(other, path)).prompt;
  await get(owner, path, put({ prompt: "Only my own wording for {{job_title}}" }));
  assert.match((await get(owner, path)).prompt, /my own wording/);
  assert.equal((await get(other, path)).prompt, before);
});

test("one account can't use up the AI allowance", async () => {
  const ask = (token) => statusOf(token, "/jobs/ai-search", { json: { query: "react" } });
  for (let i = 0; i < 5; i++) assert.notEqual(await ask(colleague), 429);
  assert.equal(await ask(colleague), 429);
  assert.notEqual(await ask(other), 429);
});

test("a new code says when its email didn't go out, but only to who is signing up", async () => {
  const email = "waiting@example.com";
  const { signupToken } = await get(null, "/auth/signup", {
    json: { email, password: "Password@123", role: "candidate", first_name: "W", last_name: "P" },
  });
  // The tests have no mailbox, so sending always fails.
  assert.equal(await statusOf(null, "/auth/resend-otp", { json: { email, signupToken } }), 502);
  assert.equal(await statusOf(null, "/auth/resend-otp", { json: { email } }), 200);
});
