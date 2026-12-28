import assert from "node:assert/strict";
import { test } from "node:test";
import { PASSWORD, startServer, TEST_OTP } from "./helpers.mjs";

const { origin, call, get, newAccount, runSql, recruiter, candidate, vendor } = await startServer();

const signUp = (email, role) =>
  call(null, "/auth/signup", { json: { email, password: PASSWORD, role, first_name: "Some", last_name: "One" } });

test("signing up can't remove or take over a candidate a vendor added", async () => {
  const email = "added@example.com";
  const added = await get(vendor, "/vendor/candidates", { json: { email, first_name: "Ann", last_name: "Lee" } });
  const pool = async () => (await get(vendor, "/vendor/candidates")).candidates.map(({ id }) => id);

  assert.equal((await signUp(email, "recruiter")).status, 409);
  const { signupToken } = (await signUp(email, "candidate")).body.data;
  assert.deepEqual(await pool(), [added.candidate_id]);
  // The password counts only once the owner of the address has confirmed it.
  assert.equal((await call(null, "/auth/login", { json: { email, password: PASSWORD } })).status, 401);

  const { accessToken } = await get(null, "/auth/verify-otp", { json: { email, otp: TEST_OTP, signupToken } });
  assert.equal((await get(accessToken, "/auth/me")).profile.id, added.candidate_id);
  assert.equal((await call(vendor, `/vendor/candidates/${added.candidate_id}`, { method: "DELETE" })).status, 409);
  assert.deepEqual(await pool(), [added.candidate_id]);
});

test("a candidate that a recruiter added gets into that profile, also with a dot in the address", async () => {
  const email = "Ann.Lee+work@gmail.com";
  const { candidate: added } = await get(recruiter, "/candidate-search", {
    json: { email, first_name: "Ann", last_name: "Lee" },
  });
  await get(null, "/auth/login-otp/request", { json: { email } });
  const { accessToken } = await get(null, "/auth/login-otp/verify", { json: { email, otp: TEST_OTP } });
  assert.equal((await get(accessToken, "/auth/me")).profile.id, added.id);
});

test("nobody can slip their own password into someone else's sign-up", async () => {
  const email = "owner@example.com";
  const verify = (signupToken) => call(null, "/auth/verify-otp", { json: { email, otp: TEST_OTP, signupToken } });
  const owner = (await signUp(email, "candidate")).body.data;
  const intruderPassword = "Intruder@123";
  const intruder = await get(null, "/auth/signup", {
    json: { email, password: intruderPassword, role: "candidate", first_name: "In", last_name: "Truder" },
  });

  // The owner has the emailed code, but it now belongs to the other sign-up.
  assert.equal((await verify(owner.signupToken)).status, 409);
  assert.equal((await verify()).status, 409);
  assert.equal((await call(null, "/auth/login", { json: { email, password: intruderPassword } })).status, 401);
  assert.notEqual(owner.signupToken, intruder.signupToken);

  // Signing up again, or signing in with the right password, lets the owner finish.
  await signUp(email, "candidate");
  const retry = await call(null, "/auth/login", { json: { email, password: PASSWORD } });
  assert.equal((await verify(retry.body.data.signupToken)).status, 200);
});

test("an unfinished sign-up can be started again", async () => {
  assert.equal((await signUp("again@example.com", "candidate")).status, 201);
  assert.equal((await signUp("again@example.com", "vendor")).status, 201);
});

test("a changed password ends every other sign-in", async () => {
  const { email, token, refreshToken } = await newAccount("candidate");
  const newPassword = "Another@123";
  const renew = (refreshToken) => call(null, "/auth/refresh-token", { json: { refreshToken } });
  assert.equal((await renew(refreshToken)).status, 200);

  const mine = await get(token, "/auth/change-password", { json: { currentPassword: PASSWORD, newPassword } });
  assert.equal((await call(token, "/auth/me")).status, 401);
  assert.equal((await renew(refreshToken)).status, 401);
  assert.equal((await call(mine.accessToken, "/auth/me")).status, 200);
  assert.equal((await renew(mine.refreshToken)).status, 200);
  assert.equal((await call(null, "/auth/login", { json: { email, password: newPassword } })).status, 200);
});

test("the current password can't be guessed", async () => {
  const { token } = await newAccount("candidate");
  const json = { currentPassword: "Wrong@1234", newPassword: "Another@123" };
  const change = () => call(token, "/auth/change-password", { json });
  for (let attempt = 0; attempt < 10; attempt++) assert.notEqual((await change()).status, 429);
  assert.equal((await change()).status, 429);
});

test("a suspended account stops at once", async () => {
  const { email, user, token, refreshToken } = await newAccount("vendor");
  assert.equal((await call(token, "/vendor/jobs")).status, 200);
  await runSql("UPDATE users SET status = 'suspended', otp = ?, otp_expires_at = ? WHERE id = ?", [
    TEST_OTP,
    "2999-01-01 00:00:00.000 +00:00",
    user.id,
  ]);
  assert.equal((await call(token, "/vendor/jobs")).status, 401);
  assert.equal((await call(null, "/auth/refresh-token", { json: { refreshToken } })).status, 401);
  // A code can't bring the account back.
  for (const path of ["/auth/verify-otp", "/auth/login-otp/verify"]) {
    assert.equal((await call(null, path, { json: { email, otp: TEST_OTP } })).status, 400, path);
  }
  // Pages open to all keep working.
  assert.equal((await call(token, "/jobs")).status, 200);
});

test("codes don't tell who has an account", async () => {
  const known = "vendor_demo@next-hire.com";
  for (const [path, more] of [
    ["/auth/resend-otp", {}],
    ["/auth/login-otp/request", {}],
    ["/auth/verify-otp", { otp: "000000" }],
    ["/auth/login-otp/verify", { otp: "000000" }],
  ]) {
    const [unknown, real] = await Promise.all(
      ["nobody@example.com", known].map((email) => call(null, path, { json: { email, ...more } })),
    );
    assert.equal(unknown.status, real.status, path);
    assert.equal(unknown.body.message, real.body.message, path);
  }
  const { accessToken } = await get(null, "/auth/login-otp/verify", { json: { email: known, otp: TEST_OTP } });
  assert.equal((await get(accessToken, "/auth/me")).user.email, known);
});

test("a route is closed to every role its rule doesn't name", async () => {
  const { jobs } = await get(null, "/jobs");
  for (const [who, path, status] of [
    [(await newAccount("recruiter")).token, `/jobs/${jobs[0].id}/public`, 200],
    [null, "/skills", 401],
    [vendor, "/skills", 403],
    [candidate, "/vendor/candidates", 403],
    [vendor, "/candidate-search/search", 403],
    [candidate, "/tickets/assignees", 403],
    [null, "/jobs", 200],
    ["not-a-real-token", "/jobs", 200],
    ["not-a-real-token", "/tickets", 401],
  ]) {
    assert.equal((await call(who, path)).status, status, path);
  }
});

test("what a job earns is only for the recruiters working on it", async () => {
  const { jobs } = await get(recruiter, "/recruiter/jobs");
  const { id } = jobs.find(({ status }) => status === "active");
  const json = {
    bill_rate_min: 777,
    bill_rate_max: 888,
    description: "Secretword for the team, as long as it has to be.",
  };
  await get(recruiter, `/recruiter/jobs/${id}`, { method: "PUT", json });
  const { token: other, user } = await newAccount("recruiter");
  const find = async (who, path = "/jobs?limit=100") => (await get(who, path)).jobs.find((job) => job.id === id);

  const theirs = await find(other);
  assert.equal(theirs.bill_rate_min, undefined);
  assert.equal(theirs.description, undefined);
  assert.equal(await find(other, "/jobs?search=secretword"), undefined);
  assert.equal((await find(recruiter, "/jobs?search=secretword")).bill_rate_max, 888);

  await get(recruiter, `/recruiter/jobs/${id}`, { method: "PUT", json: { account_manager_id: user.id } });
  assert.equal((await find(other)).bill_rate_min, 777);
});

test("a visitor gets what the public job pages show, and nothing about who is behind the job", async () => {
  const { jobs } = await get(recruiter, "/recruiter/jobs?limit=100");
  const { id } = jobs.find(({ status }) => status === "active");
  const change = (json) => get(recruiter, `/recruiter/jobs/${id}`, { method: "PUT", json });
  const shown = `id job_id title external_description company_name location job_type remote_work_allowed salary_min
    salary_max salary_currency salary_period experience_min experience_max required_skills status application_deadline deadline_passed created_at
    positions_available creator`.split(/\s+/);
  const inList = async (who, path) => (await get(who, path)).jobs.find((job) => job.id === id);
  const { user: owner } = await get(recruiter, "/auth/me");

  await change({ priority: "low" });
  const listed = await inList(null, "/jobs?limit=100");
  assert.deepEqual(Object.keys(listed).toSorted(), [...shown, "submission_count"].toSorted());
  const { job } = await get(null, `/jobs/${id}/public`);
  assert.deepEqual(
    Object.keys(job).toSorted(),
    [...shown, "preferred_skills", "education_requirements", "spoken_languages", "documents_required"].toSorted(),
  );
  for (const { creator } of [listed, job]) {
    assert.deepEqual(Object.keys(creator), ["recruiterProfile"]);
    assert.deepEqual(Object.keys(creator.recruiterProfile).toSorted(), ["company_name", "first_name", "last_name"]);
  }

  // People with another type of account don't learn whose job it is either.
  for (const theirs of [
    (await get(candidate, `/jobs/${id}`)).job,
    await inList(candidate, "/candidate/jobs?limit=100"),
    await inList(vendor, "/jobs?limit=100"),
  ]) {
    assert.doesNotMatch(
      JSON.stringify(theirs),
      new RegExp(`${owner.id}|${owner.email}|"priority"|"business_partner_id"`),
    );
  }

  await change({ priority: "high" });
  assert.equal((await inList(null, "/jobs?limit=100")).priority, "high", "shown as Featured");
});

test("a job is public until its last day is over, and its recruiters are told when it is", async () => {
  const { jobs } = await get(recruiter, "/recruiter/jobs?limit=100");
  const { id } = jobs.find(({ status }) => status === "active");
  const dayFromNow = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const find = (reply) => reply.jobs.find((job) => job.id === id);
  for (const [day, isOpen] of [
    [dayFromNow(1), true],
    [dayFromNow(0), true],
    [dayFromNow(-3), false],
    [null, true],
  ]) {
    // Nobody can set a day that is over. It becomes that by itself.
    await runSql("UPDATE jobs SET application_deadline = ? WHERE id = ?", [day && `${day} 00:00:00.000 +00:00`, id]);
    assert.equal(!!find(await get(null, "/jobs?limit=100")), isOpen, `public list, ${day}`);
    assert.equal(!!find(await get(candidate, "/candidate/jobs?limit=100")), isOpen, `candidates, ${day}`);
    assert.equal(
      find(await get(recruiter, "/recruiter/jobs?limit=100")).deadline_passed,
      !isOpen,
      `recruiters, ${day}`,
    );
    const refusal = (await call(candidate, `/candidate/jobs/${id}/apply`, { json: {} })).body.message ?? "";
    assert.equal(refusal.includes("deadline"), !isOpen, `applying, ${day}`);
  }
});

test("a web page can't be uploaded as a picture", async () => {
  const form = new FormData();
  form.append("avatar", new Blob(["<h1>Hello</h1>"], { type: "image/png" }), "page.html");
  const { profile_image_url } = await get(candidate, "/auth/me/avatar", { form });
  assert.match((await fetch(origin + profile_image_url)).headers.get("content-type"), /^image\/png/);
});
