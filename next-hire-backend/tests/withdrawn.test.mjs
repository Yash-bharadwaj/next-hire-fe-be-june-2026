import assert from "node:assert/strict";
import { test } from "node:test";
import { startMailServer, startServer } from "./helpers.mjs";

/** An application that is taken back, by the candidate, the vendor or the team, and where it counts. */
const { mails, settings } = await startMailServer();
const { call, get, login, newAccount, restart, runSql, runsOf, recruiter, candidate, vendor } = await startServer({
  AUTOMATION_NIGHT: "off",
  ...settings,
});

const put = (json) => ({ method: "PUT", json });
const inDays = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
const until = async (what, check) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`waited too long: ${what}`);
};

let count = 0;
const newJob = (more = {}, token = recruiter) =>
  get(token, "/recruiter/jobs", {
    json: {
      title: `Welder ${(count += 1)}`,
      description: "Text",
      company_name: "Harbor Lines",
      location: "Pune",
      job_type: "full_time",
      status: "active",
      ...more,
    },
  });
const apply = (job, token = candidate) => call(token, `/candidate/jobs/${job.id}/apply`, { json: {} });
const applied = async (job, token) => (await apply(job, token)).body.data.submission_id;
const withdraw = (token, id) => call(token, `/submissions/${id}/withdraw`, { method: "DELETE" });
const read = async (id) => (await get(recruiter, `/submissions/${id}`)).submission;
const move = (id, status, more) => call(recruiter, `/recruiter/submissions/${id}/status`, put({ status, ...more }));
const plan = (id) =>
  call(recruiter, "/interviews", {
    json: { submission_id: id, scheduled_at: inDays(2), interview_type: "phone", location: "+91 98450 12345" },
  });
const newInPool = async (token = vendor) => {
  count += 1;
  const json = { email: `taken${count}@example.com`, first_name: "Taken", last_name: `Back ${count}` };
  return (await get(token, "/vendor/candidates", { json })).candidate_id;
};
const submit = (job, candidate_id) => call(vendor, `/vendor/jobs/${job.id}/submit`, { json: { candidate_id } });

test("a candidate takes an application back, and the interview with it", async () => {
  const id = await applied(await newJob());
  assert.equal((await plan(id)).status, 201);
  const before = mails.length;

  const stranger = await newAccount("candidate");
  assert([403, 404].includes((await withdraw(stranger.token, id)).status));
  assert([403, 404].includes((await withdraw(vendor, id)).status));
  assert.equal((await withdraw(recruiter, id)).status, 403);

  assert.equal((await withdraw(candidate, id)).status, 200);
  const { status, status_history, reviewed_by, interviews } = await read(id);
  const last = status_history.at(-1);
  assert.deepEqual(
    [status, last.from, last.to, last.notes],
    ["withdrawn", "interview_scheduled", "withdrawn", "Withdrawn by the candidate"],
  );
  assert.deepEqual(
    interviews.map((interview) => interview.status),
    ["cancelled"],
  );
  assert(reviewed_by, "planning the interview was a review, and stays one");
  await until("the emails about the cancelled interview", () => mails.length > before);

  // It is over, until the team opens it again.
  assert.match((await withdraw(candidate, id)).body.message, /closed already/);
  assert.match((await plan(id)).body.message, /was withdrawn/);
  const again = await apply({ id: (await read(id)).job_id });
  assert.deepEqual([again.status, again.body.data.status], [200, "withdrawn"]);
  assert.equal((await move(id, "under_review")).status, 200);
  assert.equal((await plan(id)).status, 201);
});

test("nobody reviewed an application that was taken back before anyone looked", async () => {
  const id = await applied(await newJob());
  const waiting = async () => (await get(recruiter, "/submissions?awaiting_review=true&limit=100")).submissions;
  assert((await waiting()).some((one) => one.id === id));
  assert.equal((await withdraw(candidate, id)).status, 200);
  const { reviewed_at, reviewed_by } = await read(id);
  assert.deepEqual([reviewed_at ?? null, reviewed_by ?? null], [null, null]);
  assert(!(await waiting()).some((one) => one.id === id));
});

test("a vendor takes back whom they sent, and makes room for another", async () => {
  const job = await newJob({ max_submissions_allowed: 1 });
  const [first, second] = [await newInPool(), await newInPool()];
  const id = (await submit(job, first)).body.data.submission_id;
  const placesOf = async () => (await get(vendor, "/vendor/jobs?limit=100")).jobs.find((one) => one.id === job.id);
  const detail = () => get(vendor, `/vendor/jobs/${job.id}`);
  assert.equal((await submit(job, second)).status, 403);
  assert.deepEqual([(await placesOf()).total_submissions, (await detail()).can_submit_more], [1, false]);

  const other = await newAccount("vendor");
  assert([403, 404].includes((await withdraw(other.token, id)).status));
  assert.equal((await withdraw(vendor, id)).status, 200);
  const { status, status_history } = await read(id);
  assert.deepEqual([status, status_history.at(-1).notes], ["withdrawn", "Withdrawn by the vendor"]);
  assert.deepEqual([(await placesOf()).total_submissions, (await detail()).can_submit_more], [0, true]);
  assert.equal((await submit(job, second)).status, 201);
  assert.equal((await submit(job, first)).status, 409);
});

test("the team writes down who withdrew on the phone, and a placement ends with it", async () => {
  const id = await applied(await newJob());
  await plan(id);
  const refused = await move(id, "withdrawn", { notes: "Took another offer" });
  assert.deepEqual([refused.status, (await read(id)).status], [409, "interview_scheduled"]);
  const agreed = { notes: "Took another offer", cancel_interview: true };
  assert.equal((await move(id, "withdrawn", agreed)).status, 200);
  const { status, status_history, interviews } = await read(id);
  assert.deepEqual(
    [status, status_history.at(-1).notes, interviews[0].status],
    ["withdrawn", "Took another offer", "cancelled"],
  );

  const placement = async () =>
    (await get(recruiter, "/placements?limit=100")).placements.find(({ submission_id }) => submission_id === id);
  for (const [from, running] of [
    ["offered", "on_hold"],
    ["hired", "active"],
  ]) {
    assert.equal((await move(id, from)).status, 200);
    assert.equal((await placement()).status, running);
    if (from === "hired") assert.equal((await withdraw(candidate, id)).status, 400);
    assert.equal((await move(id, "withdrawn")).status, 200);
    const { status: ended, termination_reason } = await placement();
    assert.deepEqual([ended, termination_reason], ["terminated", "The candidate withdrew"]);
  }
});

test("withdrawn and rejected are counted apart, for everyone and in the report", async () => {
  const boss = await newAccount("recruiter");
  const people = [];
  for (let index = 0; index < 4; index++) people.push(await newAccount("candidate"));
  const job = await newJob({}, boss.token);
  const elsewhere = await newJob({ company_name: "Crumbs", job_type: "contract" }, boss.token);
  const ids = [];
  for (const { token } of people) ids.push(await applied(job, token));
  const other = await applied(elsewhere, people[0].token);
  const decide = (id, status) => get(boss.token, `/recruiter/submissions/${id}/status`, put({ status }));
  await decide(ids[0], "rejected");
  await decide(ids[1], "hired");
  await withdraw(people[2].token, ids[2]);
  await withdraw(people[0].token, other);

  const { byStatus } = await get(boss.token, "/submissions/stats");
  assert.deepEqual([byStatus.rejected, byStatus.withdrawn, byStatus.hired], [1, 2, 1]);
  const { submissions, statusCountsByJob } = await get(boss.token, "/submissions?status=withdrawn");
  assert.deepEqual(submissions.map(({ id }) => id).toSorted(), [ids[2], other].toSorted());
  assert.deepEqual(statusCountsByJob[job.id], { withdrawn: 1 });
  assert.equal((await get(boss.token, "/submissions?status=rejected")).submissions.length, 1);

  const report = async (query) => (await get(boss.token, `/dashboard/report?period=month${query}`)).report;
  for (const [query, outcomes] of [
    ["", { in_progress: 1, hired: 1, rejected: 1, withdrawn: 2 }],
    ["&client=crumbs", { in_progress: 0, hired: 0, rejected: 0, withdrawn: 1 }],
    ["&job_type=full_time", { in_progress: 1, hired: 1, rejected: 1, withdrawn: 1 }],
  ]) {
    const { totals, series } = await report(query);
    assert.deepEqual(totals.outcomes, outcomes, query);
    assert.equal(
      totals.applications,
      Object.values(outcomes).reduce((sum, one) => sum + one),
    );
    for (const key of ["rejected", "withdrawn"]) {
      assert.equal(
        series.reduce((sum, bar) => sum + bar[key], 0),
        outcomes[key],
      );
    }
  }

  // What the candidate sees of it.
  const { token } = people[0];
  const mine = await get(token, "/submissions/candidate/my-applications?status=withdrawn");
  assert.deepEqual(
    mine.submissions.map(({ id, status }) => [id, status]),
    [[other, "withdrawn"]],
  );
  assert.equal((await get(token, "/candidate/submissions?status=withdrawn")).submissions.length, 1);
  const { overview } = (await get(token, "/dashboard/stats")).stats ?? (await get(token, "/dashboard/stats"));
  assert.deepEqual([overview.totalApplications, overview.activeApplications], [2, 0]);
  assert.equal((await call(vendor, "/vendor/submissions?status=withdrawn")).status, 200);
});

test("events know a withdrawal, and don't take it for a rejection", async () => {
  const on = async (event_type, more = {}) => {
    const json = { name: event_type, event_type, is_active: true, ...more };
    json.actions ??= [{ kind: "notice", to: "me", title: "{{candidate.first_name}}: {{submission.status}}" }];
    return (await get(recruiter, "/automations", { json })).automation.id;
  };
  const withdrawn = await on("submission.withdrawn");
  const rejected = await on("submission.rejected");
  const reopen = await on("submission.withdrawn", {
    actions: [{ kind: "change", field: "submission.status", value: "first_round" }],
  });
  const id = await applied(await newJob());
  await withdraw(candidate, id);

  const ended = (automation, status) =>
    until(`${automation} ${status}`, async () =>
      (await runsOf(recruiter, automation)).find((run) => run.status === status),
    );
  await ended(withdrawn, "done");
  await ended(reopen, "skipped");
  assert.equal((await read(id)).status, "withdrawn", "what is over stays over");
  assert.equal((await runsOf(recruiter, rejected)).length, 0);

  // One that the team, or another system, can set by an event too.
  const close = await on("submission.created", {
    actions: [{ kind: "change", field: "submission.status", value: "withdrawn" }],
  });
  const next = await applied(await newJob());
  await ended(close, "done");
  assert.equal((await read(next)).status, "withdrawn");

  const { events } = await get(recruiter, "/automations/catalogue");
  assert(events.some(({ type, label }) => type === "submission.withdrawn" && label === "Submission Withdrawn"));
});

test("the update finds the applications that were taken back before", async () => {
  const taken = (notes) => JSON.stringify([{ from: "submitted", to: "rejected", by: "x", at: "2026-12-01", notes }]);
  const older = async (history) => {
    const id = await applied(await newJob());
    await runSql(
      "UPDATE submissions SET status = 'rejected', status_history = ?, updated_at = '2026-12-01 10:00:00.000 +00:00' WHERE id = ?",
      [history, id],
    );
    return id;
  };
  const back = await older(taken("Withdrawn by the candidate"));
  const refused = await older(taken("Not enough experience"));
  const silent = await older("[]");
  const decidedLater = await older(
    JSON.stringify([
      { from: "submitted", to: "rejected", by: "x", at: "2026-12-01", notes: "Withdrawn by the candidate" },
      { from: "rejected", to: "first_round", by: "y", at: "2026-12-02" },
      { from: "first_round", to: "rejected", by: "y", at: "2026-12-03" },
    ]),
  );
  await runSql("DELETE FROM schema_migrations WHERE id = '0041-withdrawn-submissions'");
  await restart();
  const token = await login("recruiter_demo@next-hire.com");
  const now = async (id) => (await get(token, `/submissions/${id}`)).submission;

  const { status, status_history, updated_at } = await now(back);
  assert.deepEqual(
    [status, status_history],
    ["withdrawn", [{ ...JSON.parse(taken("Withdrawn by the candidate"))[0], to: "withdrawn" }]],
  );
  assert.equal(new Date(updated_at).toISOString(), "2026-12-01T10:00:00.000Z", "nothing happened today");
  for (const id of [refused, silent, decidedLater]) assert.equal((await now(id)).status, "rejected");
});
