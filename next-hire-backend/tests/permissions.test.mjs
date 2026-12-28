import assert from "node:assert/strict";
import { test } from "node:test";
import { startServer } from "./helpers.mjs";

const { call, get, newAccount, recruiter: owner, candidate, vendor } = await startServer();
const { token: colleague, user: colleagueUser } = await newAccount("recruiter");
const { token: interviewer, user: interviewerUser } = await newAccount("recruiter");
const { token: other } = await newAccount("recruiter");

const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
const job = await get(owner, "/recruiter/jobs", {
  json: {
    title: "Permissions",
    description: "Text",
    company_name: "Acme",
    location: "Remote",
    job_type: "full_time",
    status: "active",
    account_manager_id: colleagueUser.id,
  },
});
const { candidate: person } = await get(owner, "/candidate-search", {
  json: { email: "may@example.com", first_name: "May", last_name: "Person" },
});
const sourced = await get(owner, `/recruiter/jobs/${job.id}/source-candidates`, {
  json: { candidate_ids: [person.id] },
});
const submissionPath = `/submissions/${sourced.added[0].id}`;
const { interview } = await get(owner, "/interviews", {
  json: { submission_id: sourced.added[0].id, scheduled_at: tomorrow, interviewer_id: interviewerUser.id },
});

/** What someone is told they may do with one record, on its own page and in a list. */
const mayOf = async (token, path, key) => (await get(token, path))[key].may.toSorted();
const mayInList = async (token, path, key, id) =>
  (await get(token, path))[key].find((record) => record.id === id).may.toSorted();

test("signing in tells the app what this kind of person may do", async () => {
  const mine = Object.fromEntries(
    await Promise.all(
      Object.entries({ owner, candidate, vendor }).map(async ([name, token]) => [
        name,
        (await get(token, "/auth/me")).user.may,
      ]),
    ),
  );
  for (const [rule, allowed] of [
    ["job.create", ["owner"]],
    ["candidate.view", ["owner"]],
    ["job.apply", ["candidate"]],
    ["candidate.manageOwnPool", ["vendor"]],
    ["interview.list", ["owner", "candidate"]],
    ["account.own", ["owner", "candidate", "vendor"]],
  ]) {
    for (const [name, may] of Object.entries(mine)) assert.equal(may.includes(rule), allowed.includes(name), rule);
  }
});

test("a record comes with what this person may do with it", async () => {
  const path = `/recruiter/jobs/${job.id}`;
  const shared = ["job.hide", "job.manage", "job.viewFigures"];
  const own = ["job.assign", "job.delete", ...shared];
  assert.deepEqual(await mayOf(owner, path, "job"), own);
  assert.deepEqual(await mayOf(colleague, path, "job"), shared);
  const jobs = "/recruiter/jobs?limit=100";
  assert.deepEqual(await mayInList(owner, jobs, "jobs", job.id), own);
  assert.deepEqual(await mayInList(colleague, jobs, "jobs", job.id), shared);

  const people = "/candidate-search/search?limit=100";
  assert.deepEqual(await mayInList(owner, people, "candidates", person.id), ["candidate.delete", "candidate.edit"]);
  assert.deepEqual(await mayInList(other, people, "candidates", person.id), ["candidate.edit"]);
  assert.deepEqual(await mayOf(other, `/candidate-search/${person.id}`, "candidate"), ["candidate.edit"]);

  const interviewPath = `/interviews/${interview.id}`;
  const all = ["interview.comment", "interview.edit", "interview.manage"];
  assert.deepEqual(await mayOf(colleague, interviewPath, "interview"), all);
  assert.deepEqual(await mayOf(interviewer, interviewPath, "interview"), ["interview.comment"]);

  // The job of a submission has buttons on the submission's page.
  const { submission } = await get(colleague, submissionPath);
  assert.deepEqual(submission.job.may.toSorted(), shared);
  assert(submission.may.includes("submission.manage"));
});

test("everyday records say it too, and visitors are told nothing", async () => {
  const ticket = { title: "Help", description: "Please", category: "Other" };
  const { ticket: mine } = await get(owner, "/tickets", { json: ticket });
  assert.deepEqual(await mayInList(owner, "/tickets", "tickets", mine.id), ["ticket.delete", "ticket.manage"]);
  assert.deepEqual(await mayInList(other, "/tickets", "tickets", mine.id), ["ticket.manage"]);

  const { id } = await get(owner, "/recruiter/tasks", { json: { title: "Call", job_id: job.id } });
  const tasks = `/recruiter/tasks?job_id=${job.id}`;
  assert.deepEqual(await mayInList(colleague, tasks, "tasks", id), ["task.manage"]);

  for (const token of [null, candidate]) {
    assert.doesNotMatch((await call(token, `/jobs/${job.id}/public`)).text, /"may"/);
  }
});

test("an address that is nobody's id is a page that doesn't exist", async () => {
  for (const path of ["/business-partners/abc", "/business-partners/abc/contacts", "/candidate-search/abc"]) {
    assert.equal((await call(owner, path)).status, 404, path);
  }
});
