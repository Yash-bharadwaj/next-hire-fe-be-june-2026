import assert from "node:assert/strict";
import { test } from "node:test";
import jwt from "jsonwebtoken";
import { PASSWORD, startMailServer, startServer, TEST_OTP } from "./helpers.mjs";

/**
 * The demo accounts keep the data that was there first, and everyone else works
 * in the live database. This goes through the update that split them: real
 * people and demo records in one database, and then the same data with two.
 */
const CLOCK_KEY = "only-for-tests";
const { settings } = await startMailServer();
const server = await startServer({
  ...settings,
  AUTOMATION_CLOCK_KEY: CLOCK_KEY,
  AUTH_RATE_LIMIT_MAX: "100000",
  EMAIL_RATE_LIMIT_MAX: "100000",
  RATE_LIMIT_ANONYMOUS_MAX: "100000",
});
const { origin, log, restart, call, get, newAccount, runSql, runsOf } = server;

const put = (json) => ({ method: "PUT", json });
const post = (json = {}) => ({ method: "POST", json });
const enter = (email, password = PASSWORD) => get(null, "/auth/login", { json: { email, password } });
const inLive = (sql, values) => runSql(sql, values, { live: true });
const countIn = async (table, where = {}) =>
  Number((await runSql(`SELECT COUNT(*) AS n FROM ${table}`, [], where))[0].n);
const live = { live: true };

const until = async (what, check) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`waited too long: ${what}`);
};

let count = 0;
const newJob = async (token, fields = {}) => {
  const job = {
    title: `Job ${++count}`,
    description: "Work",
    company_name: "Acme",
    location: "Pune",
    job_type: "full_time",
    status: "active",
    required_skills: ["SQL"],
    ...fields,
  };
  return get(token, "/recruiter/jobs", { json: job });
};
const jobsOf = async (token) => (await get(token, "/recruiter/jobs?limit=100")).jobs.map(({ id }) => id);
const publicJobs = async () => (await get(null, "/jobs?limit=100")).jobs.map(({ id }) => id);

/* Before the update: everything together, as it has been. */

const boss = await newAccount("recruiter", "boss@agency.co");
const administrator = "(SELECT id FROM team_roles WHERE is_administrator)";
const host = "(SELECT id FROM companies WHERE is_host)";
await runSql(`UPDATE recruiters SET role_id = ${administrator}, company_id = ${host} WHERE user_id = ?`, [
  boss.user.id,
]);
await runSql("UPDATE companies SET owner_id = ? WHERE is_host", [boss.user.id]);

const { roles } = await get(boss.token, "/roles");
const invite = async (token, email, role = "Recruiter") => {
  const role_id = roles.find(({ name }) => name === role)?.id;
  const { invitation } = await get(token, "/team", post({ first_name: "Ina", email, role_id }));
  return invitation.link.split("key=")[1];
};
const accept = (key) =>
  get(null, "/auth/invitation/accept", post({ key, password: PASSWORD, first_name: "Ina", last_name: "Vited" }));

await accept(await invite(boss.token, "lead@agency.co", "Team Lead"));
const openInvitation = await invite(boss.token, "later@agency.co");
await newAccount("recruiter", "owner@other-agency.co");
await newAccount("candidate", "Cara.Lee+jobs@gmail.com");
await newAccount("vendor", "vendor@supply.co");
await newAccount("candidate"); // At example.com, so nobody real.
const left = await newAccount("recruiter", "left@agency.co");
await runSql("UPDATE users SET status = 'suspended' WHERE id = ?", [left.user.id]);
await call(null, "/auth/signup", {
  json: { email: "unfinished@agency.co", password: PASSWORD, role: "candidate", first_name: "Un", last_name: "Done" },
});

/** Candidates that a recruiter or vendor adds have an account as well, but nobody has used it. */
const addCandidate = (token, email) =>
  get(token, "/candidate-search", {
    json: { email, first_name: "Added", last_name: "Person", phone: "+91 99999 00000" },
  });
await addCandidate(server.recruiter, "added@somewhere.co");
await get(server.vendor, "/vendor/candidates", {
  json: { email: "sent@somewhere.co", first_name: "Sent", last_name: "Person" },
});

const demoJob = await newJob(server.recruiter);
const mapping = async (token) => {
  const { theirs } = await get(token, "/automation-templates/read-file", {
    json: { kind: "import", module: "job", text: JSON.stringify({ ref: "1", name: "Cook", text: "Cooking" }) },
  });
  const content = {
    theirs,
    key: "ref",
    fields: [
      { name: "title", text: "{{name}}" },
      { name: "description", text: "{{text}}" },
      { name: "company_name", text: "Fed" },
      { name: "location", text: "Pune" },
      { name: "job_type", text: "full_time" },
    ],
  };
  const { template } = await get(token, "/automation-templates", {
    json: { kind: "import", module: "job", name: "Feed", content },
  });
  return (await get(token, `/automation-templates/${template.id}/incoming`, put({ is_active: true }))).address.url;
};
const send = async (url, data) => {
  const body = JSON.stringify(data);
  const reply = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body });
  return { status: reply.status, ...(await reply.json()) };
};
const demoAddress = await mapping(server.recruiter);
const calendarOf = async (token) => (await get(token, "/calendar-account/link", { method: "POST" })).url;
const demoCalendar = await calendarOf(server.recruiter);

/** Signed in since before there were two databases, so without a word on which one. */
const oldSignIn = ({ user }, secret = "only-for-tests") =>
  jwt.sign({ userId: user.id, email: user.email, role: user.role, session: 0 }, secret, { expiresIn: "15m" });
const { user: rita } = await get(server.recruiter, "/auth/me");

const TABLES = ["users", "recruiters", "candidates", "vendors", "jobs", "submissions", "interviews", "placements"];
const sizes = async (where) =>
  Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await countIn(t, where)])));
const before = await sizes();

await restart({ ONE_DATABASE: "" });

const [recruiter, candidate, vendor] = (
  await Promise.all(["recruiter", "candidate", "vendor"].map((role) => enter(`${role}_demo@next-hire.com`)))
).map(({ accessToken }) => accessToken);
const bossNow = await enter("boss@agency.co");
const liveBoss = bossNow.accessToken;

test("the update leaves the demo data as it was, and brings only the logins of real people", async () => {
  assert.deepEqual(await sizes(), before);
  assert.deepEqual(await sizes(live), {
    ...Object.fromEntries(TABLES.map((table) => [table, 0])),
    users: 5,
    recruiters: 3,
    candidates: 1,
    vendors: 1,
  });
  const emails = (await inLive("SELECT email FROM users ORDER BY email")).map(({ email }) => email);
  assert.deepEqual(emails, [
    "boss@agency.co",
    "cara.lee+jobs@gmail.com",
    "lead@agency.co",
    "owner@other-agency.co",
    "vendor@supply.co",
  ]);
  assert.doesNotMatch(log(), /Columns without a migration/);
});

test("real people sign in as before, with what they may do, and find an empty app", async () => {
  assert.equal(bossNow.user.team_role, "Administrator");
  assert.equal(bossNow.user.is_demo, false);
  assert(bossNow.user.may.includes("company.manage") && bossNow.user.may.includes("demo.open"));
  assert.deepEqual(await jobsOf(liveBoss), []);
  const { companies } = await get(liveBoss, "/companies");
  assert.deepEqual(
    companies.map(({ name, is_host, owner }) => [name, is_host, owner?.email ?? owner?.id]),
    [["The Next Hire", true, companies[0].owner?.email ?? boss.user.id]],
  );

  const lead = await enter("lead@agency.co");
  assert.equal(lead.user.team_role, "Team Lead");
  // Capitals in an address make no difference.
  assert.equal((await enter("Cara.Lee+Jobs@gmail.com")).user.role, "candidate");
  assert.equal((await enter("Vendor@Supply.co")).user.role, "vendor");
  const other = await enter("owner@other-agency.co");
  assert.equal(other.user.may.includes("company.manage"), false);
  assert.equal(other.user.may.includes("demo.open"), false);
  for (const email of ["left@agency.co", "unfinished@agency.co"]) {
    assert.equal((await call(null, "/auth/login", { json: { email, password: PASSWORD } })).status, 401, email);
  }
});

test("whoever was signed in during the update stays signed in, each with their own data", async () => {
  assert.equal((await get(oldSignIn(boss), "/auth/me")).user.is_demo, false);
  assert.deepEqual(await jobsOf(oldSignIn(boss)), []);
  assert.equal((await get(oldSignIn({ user: rita }), "/auth/me")).user.is_demo, true);
  assert((await jobsOf(oldSignIn({ user: rita }))).includes(demoJob.id));

  const renew = async (refreshToken) =>
    (await get(null, "/auth/refresh-token", { json: { refreshToken } })).accessToken;
  assert.deepEqual(await jobsOf(await renew(oldSignIn(boss, "only-for-tests-too"))), []);
  assert((await jobsOf(await renew(oldSignIn({ user: rita }, "only-for-tests-too")))).includes(demoJob.id));
  assert.equal((await call(null, "/auth/refresh-token", { json: { refreshToken: "nonsense" } })).status, 401);
});

test("neither side sees, opens or changes a record of the other", async () => {
  const job = await newJob(liveBoss);
  assert.deepEqual(await jobsOf(liveBoss), [job.id]);
  assert.equal((await jobsOf(recruiter)).includes(job.id), false);
  // Its number starts from the beginning, whatever the demo data has reached.
  assert.match(job.job_id, /-0*1$/);
  for (const [token, id] of [
    [liveBoss, demoJob.id],
    [recruiter, job.id],
  ]) {
    assert.equal((await call(token, `/recruiter/jobs/${id}`)).status, 404);
    assert.equal((await call(token, `/recruiter/jobs/${id}`, put({ title: "Mine" }))).status, 404);
    assert.equal((await call(token, `/recruiter/jobs/${id}`, { method: "DELETE" })).status, 404);
  }
  assert.equal((await call(candidate, `/candidate/jobs/${job.id}/apply`, post())).status, 404);
  assert.equal(await countIn("jobs"), before.jobs);
});

test("visitors see the live jobs, and a link to a job opens it wherever it is", async () => {
  const job = await newJob(liveBoss);
  const shown = await publicJobs();
  assert(shown.includes(job.id));
  assert.equal(shown.includes(demoJob.id), false);
  assert.equal((await get(null, `/jobs/${job.id}/public`)).job.title, job.title);
  assert.equal((await get(null, `/jobs/${demoJob.id}/public`)).job.title, demoJob.title);
  assert.equal((await call(null, "/jobs/00000000-0000-4000-8000-000000000000/public")).status, 404);
  assert.equal((await call(null, "/jobs/nonsense/public")).status, 404);
  // Signed in, each sees their own.
  assert((await get(candidate, "/jobs?limit=100")).jobs.some(({ id }) => id === demoJob.id));
});

test("who signs up now starts in the live database, all the way to a submission", async () => {
  const people = await countIn("users");
  const { token, email, refreshToken } = await newAccount("candidate", "nina@new-people.co");
  assert.equal(await countIn("users"), people);
  const job = await newJob(liveBoss);
  await get(token, `/candidate/jobs/${job.id}/apply`, post());
  const { submissions } = await get(liveBoss, "/submissions?limit=100");
  assert(submissions.some((one) => one.job_id === job.id));
  assert.equal(await countIn("submissions"), before.submissions);
  assert.equal((await call(null, "/auth/refresh-token", { json: { refreshToken } })).status, 200);

  // A code instead of a password.
  await get(null, "/auth/login-otp/request", { json: { email } }).catch(() => undefined);
  assert.equal((await get(null, "/auth/login-otp/verify", { json: { email, otp: TEST_OTP } })).user.is_demo, false);
  assert.equal(
    (await get(null, "/auth/login-otp/request", { json: { email: "candidate_demo@next-hire.com" } })) ?? null,
    null,
  );
  const demo = await get(null, "/auth/login-otp/verify", {
    json: { email: "candidate_demo@next-hire.com", otp: TEST_OTP },
  });
  assert.equal(demo.user.is_demo, true);
});

test("an address that has an account can't sign up again on the other side", async () => {
  const details = { password: PASSWORD, role: "candidate", first_name: "A", last_name: "B" };
  for (const email of ["recruiter_demo@next-hire.com", "boss@agency.co", "CARA.LEE+jobs@gmail.com"]) {
    assert.equal((await call(null, "/auth/signup", { json: { email, ...details } })).status, 409, email);
  }
  // One that never finished, or left before the update, starts anew.
  assert.equal((await call(null, "/auth/signup", { json: { email: "unfinished@agency.co", ...details } })).status, 201);
});

test("candidates of the demo data don't stand in the way of real ones", async () => {
  const profile = { password: PASSWORD, role: "candidate", first_name: "Real", last_name: "One" };
  for (const email of ["added@somewhere.co", "sent@somewhere.co"]) {
    // They have no login to use, so there is nothing to sign in to or to reset.
    await get(null, "/auth/login-otp/request", { json: { email } });
    assert.equal((await call(null, "/auth/login-otp/verify", { json: { email, otp: TEST_OTP } })).status, 400);
    const { signupToken } = await get(null, "/auth/signup", { json: { email, ...profile } });
    const { user } = await get(null, "/auth/verify-otp", { json: { email, otp: TEST_OTP, signupToken } });
    assert.deepEqual([user.is_demo, user.first_name], [false, "Real"]);
  }
  const names = (await get(recruiter, "/candidate-search/search?limit=100")).candidates.map(
    ({ first_name }) => first_name,
  );
  assert(names.includes("Added") && !names.includes("Real"));
  // The addresses are the same, but it is the real person that is found here.
  const { candidates: found } = await get(liveBoss, "/candidate-search/search?search=Added");
  assert(
    found.every(({ first_name }) => first_name === "Real"),
    JSON.stringify(found),
  );

  // One that is added now comes in with a code, as before.
  await addCandidate(liveBoss, "fresh@somewhere.co");
  await get(null, "/auth/login-otp/request", { json: { email: "fresh@somewhere.co" } });
  const fresh = await get(null, "/auth/login-otp/verify", { json: { email: "fresh@somewhere.co", otp: TEST_OTP } });
  assert.deepEqual([fresh.user.is_demo, fresh.user.first_name], [false, "Added"]);
});

test("a new password counts where the account is", async () => {
  const email = "forgetful@agency.co";
  await newAccount("vendor", email);
  await call(null, "/auth/forgot-password", { json: { email } });
  const [{ reset_token: token }] = await inLive("SELECT reset_token FROM users WHERE email = ?", [email]);
  assert(token);
  assert.equal((await call(null, "/auth/reset-password", { json: { token, newPassword: "Another@123" } })).status, 200);
  assert.equal((await enter(email, "Another@123")).user.is_demo, false);
  assert.equal((await call(null, "/auth/login", { json: { email, password: PASSWORD } })).status, 401);
  assert.equal(
    (await call(null, "/auth/reset-password", { json: { token: "x", newPassword: "Another@123" } })).status,
    400,
  );

  // The administrator has the same account on both sides, and it is the live one that changes.
  const json = { currentPassword: PASSWORD, newPassword: "Another@123" };
  const changed = await get((await enter("boss@agency.co")).accessToken, "/auth/change-password", { json });
  assert.equal((await get(changed.accessToken, "/auth/me")).user.is_demo, false);
  assert.equal((await enter("boss@agency.co", "Another@123")).user.is_demo, false);
  await inLive(
    "UPDATE users SET password = (SELECT password FROM users WHERE email = 'lead@agency.co') WHERE email = ?",
    ["boss@agency.co"],
  );
});

test("addresses given to other systems and to calendars keep working, each for its own data", async () => {
  const { accessToken: token } = await enter("boss@agency.co");
  const liveAddress = await mapping(token);
  const [toDemo, toLive] = [`Demo ${Date.now()}`, `Live ${Date.now()}`];
  assert.equal((await send(demoAddress, { ref: "1", name: toDemo, text: "x" })).data.added, 1);
  assert.equal((await send(liveAddress, { ref: "1", name: toLive, text: "x" })).data.added, 1);
  assert.equal((await send(`${liveAddress}x`, { ref: "1", name: "No", text: "x" })).status, 404);
  const named = async (who, name) => (await get(who, `/recruiter/jobs?search=${encodeURIComponent(name)}`)).jobs.length;
  assert.deepEqual([await named(recruiter, toDemo), await named(recruiter, toLive)], [1, 0]);
  assert.deepEqual([await named(token, toDemo), await named(token, toLive)], [0, 1]);

  // The first message of a system without a mapping.
  const { url } = await get(token, "/automation-templates/first-message", { method: "POST" });
  assert.equal((await send(url, { hello: 1 })).status, 200);
  assert.match((await get(token, "/automation-templates/first-message")).text, /hello/);
  assert.equal((await get(recruiter, "/automation-templates/first-message")).text, null);

  const liveCalendar = await calendarOf(token);
  for (const calendar of [demoCalendar, liveCalendar]) assert.equal((await fetch(calendar)).status, 200);
  assert.equal((await fetch(liveCalendar.replace(".ics", "x.ics"))).status, 404);
});

test("an invitation leads to the data it was sent from, also when signing in later", async () => {
  assert.equal(
    (await get(null, "/auth/invitation", post({ key: openInvitation }))).invitation.email,
    "later@agency.co",
  );
  assert.equal((await accept(openInvitation)).user.is_demo, true);
  assert.equal((await enter("later@agency.co")).user.is_demo, true);

  const { accessToken: token } = await enter("boss@agency.co");
  const { roles: liveRoles } = await get(token, "/roles");
  const role_id = liveRoles.find(({ name }) => name === "Recruiter").id;
  const { invitation } = await get(token, "/team", post({ first_name: "Ina", email: "new@agency.co", role_id }));
  assert.equal((await accept(invitation.link.split("key=")[1])).user.is_demo, false);
  assert.equal((await enter("new@agency.co")).user.is_demo, false);
  assert.equal((await call(null, "/auth/invitation", post({ key: "x".repeat(43) }))).status, 410);
});

test("whoever runs the app can open the demo data, and nobody else", async () => {
  const { accessToken: token } = await enter("boss@agency.co");
  const demo = await get(token, "/auth/demo", { method: "POST" });
  assert.equal(demo.user.is_demo, true);
  assert.equal(demo.user.team_role, "Administrator");
  assert((await jobsOf(demo.accessToken)).includes(demoJob.id));
  const renewed = await get(null, "/auth/refresh-token", { json: { refreshToken: demo.refreshToken } });
  assert.equal((await get(renewed.accessToken, "/auth/me")).user.is_demo, true);
  // The way back is their own sign-in, never one that the demo data gives.
  assert.equal((await call(demo.accessToken, "/auth/demo", { method: "POST" })).status, 409);
  assert.equal((await get(token, "/auth/me")).user.is_demo, false);

  for (const other of [recruiter, candidate, vendor, (await enter("lead@agency.co")).accessToken]) {
    assert.equal((await call(other, "/auth/demo", { method: "POST" })).status, 403);
  }

  // An administrator from after the update gets their account there the first time.
  const { roles: liveRoles } = await get(token, "/roles");
  const role_id = liveRoles.find(({ name }) => name === "Administrator").id;
  const { invitation } = await get(token, "/team", post({ first_name: "Second", email: "second@agency.co", role_id }));
  const second = await accept(invitation.link.split("key=")[1]);
  for (let time = 0; time < 2; time++) {
    const there = await get(second.accessToken, "/auth/demo", { method: "POST" });
    assert.deepEqual([there.user.email, there.user.team_role], ["second@agency.co", "Administrator"]);
    assert((await jobsOf(there.accessToken)).includes(demoJob.id));
  }
  assert.equal((await enter("second@agency.co")).user.is_demo, false);
});

test("files and pictures go to whoever sent them", async () => {
  const picture = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  for (const token of [(await enter("lead@agency.co")).accessToken, recruiter]) {
    const form = new FormData();
    form.append("avatar", new Blob([picture], { type: "image/png" }), "me.png");
    const { profile_image_url } = await get(token, "/auth/me/avatar", { form });
    assert.equal((await get(token, "/auth/me")).user.profile_image_url, profile_image_url);
    assert.equal((await fetch(`${origin}${profile_image_url}`)).status, 200);
  }
});

test("events run on both sides at the same time, each for its own records", async () => {
  // A server that is stopped in the middle of a round says so, which is of no interest here.
  const earlier = log().length;
  const { accessToken: token } = await enter("boss@agency.co");
  const automate = async (who) =>
    (
      await get(who, "/automations", {
        json: {
          name: "Tell me",
          event_type: "job.created",
          is_active: true,
          actions: [{ kind: "notice", to: "me", title: "New: {{job.title}}" }],
        },
      })
    ).automation.id;
  const [demoOne, liveOne] = [await automate(recruiter), await automate(token)];
  const [demoNew, liveNew] = await Promise.all([newJob(recruiter), newJob(token)]);
  const only = async (who, id, job) => {
    const run = await until("the notice", async () => (await runsOf(who, id)).find(({ status }) => status === "done"));
    assert.equal(run.event.record_id, job.id);
    assert.equal((await runsOf(who, id)).length, 1);
  };
  await only(recruiter, demoOne, demoNew);
  await only(token, liveOne, liveNew);
  const tick = (key) => fetch(`${origin}/api/v1/automation-clock`, { method: "POST", headers: { "x-clock-key": key } });
  assert.equal((await tick(CLOCK_KEY)).status, 200);
  assert.equal((await tick("wrong")).status, 404);
  assert.doesNotMatch(log().slice(earlier), /could not look for work|No database is chosen/);
});

test("many requests at once never end up on the wrong side", async () => {
  const { accessToken: token } = await enter("boss@agency.co");
  const [demoBefore, liveBefore] = [await countIn("jobs"), await countIn("jobs", live)];
  const EACH = 40;
  const made = await Promise.all(
    Array.from({ length: 2 * EACH }, async (_, index) => {
      const isLive = index % 2 === 0;
      const { id } = await newJob(isLive ? token : recruiter, { company_name: isLive ? "Live Co" : "Demo Co" });
      const { status } = await call(isLive ? recruiter : token, `/recruiter/jobs/${id}`);
      assert.equal(status, 404);
      return id;
    }),
  );
  assert.equal(new Set(made).size, 2 * EACH);
  assert.deepEqual([await countIn("jobs"), await countIn("jobs", live)], [demoBefore + EACH, liveBefore + EACH]);
  const strangers = (where, name) => runSql("SELECT id FROM jobs WHERE company_name = ?", [name], where);
  assert.deepEqual([await strangers({}, "Live Co"), await strangers(live, "Demo Co")], [[], []]);
  // Numbers are given once on each side.
  const numbers = (await inLive("SELECT job_id FROM jobs")).map(({ job_id }) => job_id);
  assert.equal(new Set(numbers).size, numbers.length);
});

test("the next start changes nothing, and brings nobody back who was deleted", async () => {
  await inLive("DELETE FROM users WHERE email = 'vendor@supply.co'");
  const [demoBefore, liveBefore] = [await sizes(), await sizes(live)];
  await restart();
  assert.deepEqual([await sizes(), await sizes(live)], [demoBefore, liveBefore]);
  assert.equal((await enter("boss@agency.co")).user.is_demo, false);
  assert.equal((await enter("recruiter_demo@next-hire.com")).user.is_demo, true);
});
