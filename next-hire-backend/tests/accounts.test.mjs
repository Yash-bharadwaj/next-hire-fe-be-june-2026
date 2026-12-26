import assert from "node:assert/strict";
import { test } from "node:test";
import { PASSWORD, startServer, TEST_OTP } from "./helpers.mjs";

const { call, get, login, newAccount, recruiter, candidate, vendor } = await startServer();

const signUp = async (role) => {
  const email = `${role}${Date.now()}@example.com`;
  const { signupToken } = await get(null, "/auth/signup", {
    json: { email, password: PASSWORD, role, first_name: "New", last_name: "Person", company_name: "New Co" },
  });
  return { email, signupToken };
};

test("a new account works only after its email address is confirmed", async () => {
  const { email, signupToken } = await signUp("recruiter");
  assert.notEqual((await call(null, "/auth/login", { json: { email, password: PASSWORD } })).status, 200);
  assert.equal((await call(null, "/auth/verify-otp", { json: { email, otp: "000000" } })).status, 400);
  const verified = await get(null, "/auth/verify-otp", { json: { email, otp: TEST_OTP, signupToken } });
  const { user } = verified.data ?? verified;
  assert.equal(`${user.first_name} ${user.last_name}`, "New Person");
  assert(await login(email));
});

test("every error is answered in the same shape", async () => {
  const replies = await Promise.all([
    call(null, "/recruiter/jobs"),
    call(candidate, "/recruiter/jobs"),
    call(recruiter, "/business-partners/00000000-0000-4000-8000-000000000000"),
    call(recruiter, "/placements/00000000-0000-4000-8000-000000000000"),
    call(recruiter, "/skills"),
    call(candidate, "/skills/00000000-0000-4000-8000-000000000000", { method: "DELETE" }),
  ]);
  assert.deepEqual(
    replies.map((reply) => reply.status),
    [401, 403, 404, 404, 403, 404],
  );
  for (const { body } of replies) {
    assert.equal(body.success, false);
    assert.equal(typeof body.message, "string");
  }
});

test("asking for a new password doesn't tell whether the address is known", async () => {
  const ask = (email) => call(null, "/auth/forgot-password", { json: { email } });
  assert.equal((await ask("nobody@example.com")).text, (await ask("vendor_demo@next-hire.com")).text);
});

test("guessing passwords is stopped", async () => {
  const wrong = { json: { email: "nobody@example.com", password: "wrong" } };
  const statuses = [];
  for (let i = 0; i < 12; i++) statuses.push((await call(null, "/auth/login", wrong)).status);
  assert.equal(statuses[0], 401);
  assert.equal(statuses.at(-1), 429);
});

test("another recruiter sees nothing of the demo recruiter's work", async () => {
  const { token: other } = await newAccount("recruiter");
  const [job] = (await get(recruiter, "/recruiter/jobs")).jobs;
  assert.equal((await call(other, `/recruiter/jobs/${job.id}`)).status, 403);
  assert.equal((await get(other, "/submissions")).pagination.totalItems, 0);
  assert.equal((await get(other, "/dashboard/stats")).overview.totalJobs, 0);
  assert.equal((await call(other, `/candidate-search/match/${job.id}`)).status, 403);
  // Allowed, and only stopped by the missing AI key.
  assert.equal((await call(recruiter, `/candidate-search/match/${job.id}`)).status, 409);
});

test("a candidate can change the notes of their own interview only", async () => {
  const { token: other } = await newAccount("candidate");
  const [{ id }] = (await get(candidate, "/interviews")).interviews;
  const change = (who, json) => call(who, `/interviews/${id}`, { method: "PUT", json });
  assert.equal((await change(other, { notes: "not mine" })).status, 403);
  assert.equal((await change(candidate, { notes: "mine" })).status, 200);
  assert.equal((await change(candidate, { status: "completed" })).status, 403);
  assert.equal((await get(recruiter, `/interviews/${id}`)).interview.notes, "mine");
});

test("what happened with a candidate on a job is for the recruiters on that job", async () => {
  const { user, token: colleague } = await newAccount("recruiter");
  const [interview] = (await get(recruiter, "/interviews")).interviews;
  const { job_id, candidate_id } = interview.submission;
  const details = (who) => get(who, `/candidate-search/${candidate_id}`);

  const mine = await details(recruiter);
  assert(mine.submissions.length > 0 && mine.interviews.length > 0);
  assert.equal(mine.other_submissions, 0);
  const theirs = await details(colleague);
  assert.equal(theirs.candidate.id, candidate_id);
  assert.deepEqual([theirs.submissions, theirs.interviews], [[], []]);
  assert.equal(theirs.other_submissions, mine.submissions.length);

  const edit = () => call(colleague, `/interviews/${interview.id}`, { method: "PUT", json: { location: "Room 2" } });
  const remind = () => call(colleague, `/interviews/${interview.id}/send-reminder`, { method: "POST" });
  const remove = () => call(colleague, `/interviews/${interview.id}`, { method: "DELETE" });
  for (const action of [edit, remind, remove]) assert.equal((await action()).status, 403);

  // Every role on the job counts, not only its creator and assignee.
  for (const role of ["primary_recruiter_id", "account_manager_id"]) {
    const others = { primary_recruiter_id: null, account_manager_id: null };
    await get(recruiter, `/recruiter/jobs/${job_id}`, { method: "PUT", json: { ...others, [role]: user.id } });
    assert.equal((await edit()).status, 200, role);
    assert.notEqual((await remind()).status, 403, role);
    assert.equal((await details(colleague)).submissions.length, 1, role);
    // They can edit the job, but not make it theirs and then delete it.
    for (const path of [`/jobs/${job_id}`, `/recruiter/jobs/${job_id}`]) {
      const change = (json) => call(colleague, path, { method: "PUT", json });
      assert.equal((await change({ assigned_to: user.id })).status, 403, path);
      assert.equal((await change({ assigned_to: null })).status, 403, path);
      assert.equal((await change({ priority: "high" })).status, 200, path);
    }
    assert.equal((await call(colleague, `/jobs/${job_id}`, { method: "DELETE" })).status, 403, role);
  }
});

test("what the agency earns and thinks stays with its recruiters", async () => {
  const [placement] = (await get(recruiter, "/placements")).placements;
  await get(recruiter, `/placements/${placement.id}`, {
    method: "PUT",
    json: { commission_percentage: 12, commission_amount: 14400, performance_notes: "secret thought" },
  });
  const [job] = (await get(recruiter, "/recruiter/jobs")).jobs;
  await get(recruiter, `/recruiter/jobs/${job.id}/notes`, { json: { title: "x", content: "secret note" } });

  const internal = /"(commission_amount|commission_percentage|billing_rate|bill_rate_min|ai_reasoning)"|secret/;
  assert.match((await call(recruiter, `/placements/${placement.id}`)).text, internal);
  for (const [who, path] of [
    [null, "/jobs"],
    [null, `/jobs/${job.id}/public`],
    [candidate, "/placements"],
    [candidate, `/placements/${placement.id}`],
    [candidate, `/jobs/${job.id}`],
    [vendor, "/placements"],
    [vendor, `/placements/${placement.id}`],
    [vendor, `/vendor/jobs/${job.id}`],
  ]) {
    const reply = await call(who, path);
    assert.equal(reply.status, 200, path);
    assert.doesNotMatch(reply.text, internal, path);
  }
});

test("clients and interview scores are for recruiters only", async () => {
  const { businessPartner: partner } = await get(recruiter, "/business-partners", { json: { name: "Acme" } });
  for (const path of ["", "/stats", `/${partner.id}`, `/${partner.id}/contacts`, `/${partner.id}/revenue-trend`]) {
    for (const who of [candidate, vendor]) {
      assert.equal((await call(who, `/business-partners${path}`)).status, 403, path);
    }
  }

  const [{ id }] = (await get(recruiter, "/interviews")).interviews;
  await get(recruiter, `/interviews/${id}`, { method: "PUT", json: { rating: 2, feedback: "weak on testing" } });
  assert.match((await call(recruiter, `/interviews/${id}`)).text, /weak on testing/);
  for (const path of ["/interviews", `/interviews/${id}`]) {
    assert.doesNotMatch((await call(candidate, path)).text, /"rating"|"feedback"|weak on testing/, path);
  }
});

test("phone numbers are accepted the way people write them", async () => {
  const add = (phone) =>
    call(vendor, "/vendor/candidates", {
      json: { first_name: "Ann", last_name: "Lee", email: `ann${Math.random()}@example.com`, phone },
    });
  for (const phone of ["+1 (415) 555-0100", "415-555-0100", "+91 98765 43210", "415 555 0100 ext. 12"]) {
    assert.equal((await add(phone)).status, 201, phone);
  }
  for (const phone of ["123", "call me", "12345678901234567890"]) assert.equal((await add(phone)).status, 400, phone);
});

test("other recruiters see only the name of a client", async () => {
  await get(recruiter, "/business-partners", {
    json: { name: "Private Client", is_client: true, tax_id: "SECRET-TAX", primary_email: "secret@example.com" },
  });
  const { token: other } = await newAccount("recruiter");
  const mine = await get(other, "/business-partners");
  assert.equal(mine.businessPartners.length, 0);
  const { businessPartners } = await get(other, "/business-partners?scope=all&facet=status");
  const client = businessPartners.find(({ name }) => name === "Private Client");
  assert.deepEqual(client, { id: client.id, name: "Private Client", country: client.country, may: [] });
  assert.equal((await get(other, "/business-partners?scope=all&search=secret")).businessPartners.length, 0);

  const contact = (
    await get(recruiter, `/business-partners/${client.id}/contacts`, { json: { name: "Private Contact" } })
  ).contact;
  for (const path of ["", "/activity", "/jobs", "/detail-stats", "/revenue-trend"]) {
    assert.equal((await call(other, `/business-partners/${client.id}${path}`)).status, 403, path);
    assert.equal((await call(recruiter, `/business-partners/${client.id}${path}`)).status, 200, path);
  }
  const contactPath = `/business-partners/${client.id}/contacts/${contact.id}`;
  assert.equal((await call(other, contactPath, { method: "PUT", json: { name: "Changed" } })).status, 403);
  assert.equal((await call(other, contactPath, { method: "DELETE" })).status, 403);
  assert.equal((await call(recruiter, contactPath, { method: "DELETE" })).status, 200);
});
