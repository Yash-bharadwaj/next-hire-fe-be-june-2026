import assert from "node:assert/strict";
import { test } from "node:test";
import { startServer } from "./helpers.mjs";

const { call, get, recruiter, candidate } = await startServer();

const addCandidate = async (first_name) =>
  (
    await get(recruiter, "/candidate-search", {
      json: { email: `${first_name}@example.com`.toLowerCase(), first_name, last_name: "Tester" },
    })
  ).candidate;

const LISTS = [
  ["/recruiter/jobs", "jobs", "title", "status"],
  ["/candidate-search/search", "candidates", "name", "availability_status"],
  ["/placements", "placements", "start_date", "status"],
];

for (const [path, key, sortField, filterField] of LISTS) {
  test(`${path} pages, sorts and filters, and refuses what it doesn't know`, async () => {
    if (key === "candidates") for (const name of ["Ann", "Bob", "Cid"]) await addCandidate(name);
    const all = await get(recruiter, `${path}?limit=100&sort_by=${sortField}`);
    const { totalItems } = all.pagination;
    assert.equal(all[key].length, totalItems);

    const seen = new Set();
    for (let page = 1; page <= totalItems; page++) {
      (await get(recruiter, `${path}?limit=1&page=${page}`))[key].forEach((row) => seen.add(row.id));
    }
    assert.equal(seen.size, totalItems);

    const { options } = await get(recruiter, `${path}?facet=${filterField}`);
    const filters = encodeURIComponent(JSON.stringify({ [filterField]: [options[0].value] }));
    assert((await get(recruiter, `${path}?filters=${filters}`)).pagination.totalItems > 0);

    for (const query of ["sort_by=password", "sort_by=constructor", "filters=x", "facet=password"]) {
      assert.equal((await call(recruiter, `${path}?${query}`)).status, 400, query);
    }
  });
}

test("a candidate moves from the list to a placement", async () => {
  const { id } = await addCandidate("Hira");
  const [job] = (await get(recruiter, "/recruiter/jobs")).jobs;
  const sourced = await get(recruiter, `/recruiter/jobs/${job.id}/source-candidates`, {
    json: { candidate_ids: [id] },
  });
  const [submission] = sourced.added;

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await get(recruiter, "/interviews", { json: { submission_id: submission.id, scheduled_at: tomorrow } });
  const details = await get(recruiter, `/candidate-search/${id}`);
  assert.equal(details.interviews.length, 1);
  // The lists show the address, so they are searched by it.
  const byEmail = async (path) => (await get(recruiter, `${path}?search=hira@example.com`)).pagination.totalItems;
  assert.equal(await byEmail("/submissions"), 1);
  assert.equal(await byEmail("/interviews"), 1);

  for (const [status, placementStatus] of [
    ["offered", "on_hold"],
    ["hired", "active"],
  ]) {
    await get(recruiter, `/recruiter/submissions/${submission.id}/status`, { method: "PUT", json: { status } });
    const { placements } = await get(recruiter, "/placements?limit=100");
    const mine = placements.filter((placement) => placement.submission_id === submission.id);
    assert.deepEqual(
      mine.map((placement) => placement.status),
      [placementStatus],
    );
  }

  const answer = await get(recruiter, `/submissions/${submission.id}`);
  assert.deepEqual(
    answer.submission.status_history.map(({ to }) => to),
    ["interview_scheduled", "offered", "hired"],
  );
  assert.equal(answer.submission.interviews.length, 1);
  assert(!("notes" in answer.submission.interviews[0]), "those are for the interviewers");
  const hired = await get(recruiter, `/candidate-search/${id}`);
  assert.equal((hired.candidate ?? hired).availability_status, "not_available");
});

test("a changed or deleted note is gone everywhere, and a private one never shows", async () => {
  const [{ id }] = (await get(recruiter, "/interviews")).interviews;
  const path = `/interviews/${id}`;
  const lastNote = async () => (await get(recruiter, path)).interview.notes;
  const add = async (content, isPrivate = false) =>
    (await get(recruiter, `${path}/notes`, { json: { title: "t", content, isPrivate } })).notes_history.at(-1);

  const first = await add("first");
  const second = await add("second");
  await add("only for me", true);
  assert.equal(await lastNote(), "second");
  assert.doesNotMatch((await call(candidate, path)).text, /only for me/);

  await get(recruiter, `${path}/notes/${second.id}`, { method: "PUT", json: { title: "t", content: "changed" } });
  assert.equal(await lastNote(), "changed");
  await get(recruiter, `${path}/notes/${second.id}`, { method: "DELETE" });
  assert.equal(await lastNote(), "first");
  await get(recruiter, `${path}/notes/${first.id}`, { method: "DELETE" });
  assert.notEqual(await lastNote(), "first");
});

test("a job keeps its number and owner when it is edited", async () => {
  const [job] = (await get(recruiter, "/recruiter/jobs")).jobs;
  await get(recruiter, `/recruiter/jobs/${job.id}`, {
    method: "PUT",
    json: { title: "New title", job_id: "HACKED", created_by: "someone else" },
  });
  const { job: saved } = await get(recruiter, `/recruiter/jobs/${job.id}`);
  assert.equal(saved.title, "New title");
  assert.equal(saved.job_id, job.job_id);
  assert.equal(saved.created_by, job.created_by);
});

test("jobs for me asks for skills first, then matches whole skills only", async () => {
  const forMe = () => get(candidate, "/candidate/jobs?for_me=true&limit=100");
  const before = await forMe();
  assert.deepEqual([before.jobs.length, before.needs_skills], [0, true]);

  const addJob = async (title, required_skills) =>
    get(recruiter, "/recruiter/jobs", {
      json: {
        title,
        description: "Text",
        company_name: "Acme",
        location: "Remote",
        job_type: "full_time",
        status: "active",
        required_skills,
      },
    });
  for (const [title, skills] of [
    ["Only C", ["c"]],
    ["Not C", ["Cobol", "React"]],
    ["C at work", ["C (embedded)"]],
  ]) {
    await addJob(title, skills);
  }
  await get(candidate, "/skills", { json: { skill_name: "C", category: "technical", proficiency_level: "expert" } });
  const after = await forMe();
  assert.deepEqual(after.jobs.map(({ title }) => title).sort(), ["C at work", "Only C"]);
  assert.equal(after.needs_skills, false);
});

test("a skill can be on a profile once, however it is typed", async () => {
  const add = (skill_name) =>
    call(candidate, "/skills", { json: { skill_name, category: "technical", proficiency_level: "expert" } });
  assert.equal((await add("React")).status, 201);
  assert.equal((await add(" react ")).status, 400);
  const { body } = await add("Vue");
  const rename = (skill_name) =>
    call(candidate, `/skills/${body.data.skill.id}`, { method: "PUT", json: { skill_name } });
  assert.equal((await rename("REACT")).status, 400);
  assert.equal((await rename("VUE")).status, 200);
});

test("a saved job stays saved until its heart is taken off", async () => {
  const saved = async () => (await get(candidate, "/candidate/jobs?saved=true")).jobs.map(({ id }) => id);
  const [{ id }] = (await get(candidate, "/candidate/jobs")).jobs;
  await get(candidate, `/candidate/jobs/${id}/saved`, { method: "PUT" });
  await get(candidate, `/candidate/jobs/${id}/saved`, { method: "PUT" });
  assert.deepEqual(await saved(), [id]);
  await get(candidate, `/candidate/jobs/${id}/saved`, { method: "DELETE" });
  assert.deepEqual(await saved(), []);
});

test("the next interview comes first, then the past ones from the newest back", async () => {
  const { id: submission_id } = (await get(recruiter, "/submissions?limit=1")).submissions[0];
  const own = [];
  for (const days of [-30, 9, -2, 3]) {
    const scheduled_at = new Date(Date.now() + days * 24 * 60 * 60_000).toISOString();
    const { interview } = await get(recruiter, "/interviews", {
      json: { submission_id, scheduled_at, interview_type: "phone", replace: true },
    });
    own.push([interview.id, days]);
    // An application has one planned interview at a time.
    await get(recruiter, `/interviews/${interview.id}`, { method: "PUT", json: { status: "completed" } });
  }
  const days = new Map(own);
  const { interviews } = await get(recruiter, "/interviews?limit=100");
  assert.deepEqual(
    interviews.flatMap(({ id }) => days.get(id) ?? []),
    [3, 9, -2, -30],
  );
});

test("a planned interview is only moved by someone who means it", async () => {
  const { id: submission_id } = (await get(recruiter, "/submissions?limit=1")).submissions[0];
  const at = (days) => new Date(Date.now() + days * 24 * 60 * 60_000).toISOString();
  const plan = (days, more = {}) =>
    call(recruiter, "/interviews", {
      json: { submission_id, scheduled_at: at(days), interview_type: "phone", ...more },
    });
  // Whatever an earlier test planned moves along.
  const first = await plan(20, { replace: true });
  assert(first.status < 300, first.text);
  const { id, scheduled_at } = first.body.data.interview;
  const again = await plan(21);
  assert.equal(again.status, 409);
  assert.match(again.body.message, /already has an interview on /);
  assert.equal((await get(recruiter, `/interviews/${id}`)).interview.scheduled_at, scheduled_at);
  const moved = await plan(21, { replace: true });
  assert.equal(moved.body.data.interview.id, id);
  await get(recruiter, `/interviews/${id}`, { method: "PUT", json: { status: "completed" } });
});

/** A new candidate in a new job. */
let count = 0;
const newApplication = async () => {
  count += 1;
  const job = await get(recruiter, "/recruiter/jobs", {
    json: {
      title: "Fitter",
      description: "Text",
      company_name: "Acme",
      location: "Pune",
      job_type: "contract",
      status: "active",
    },
  });
  const { candidate: person } = await get(recruiter, "/candidate-search", {
    json: { email: `fitter${count}@example.com`, first_name: "Fitter", last_name: `Number ${count}` },
  });
  const { added } = await get(recruiter, `/recruiter/jobs/${job.id}/source-candidates`, {
    json: { candidate_ids: [person.id] },
  });
  const [{ id }] = added;
  return {
    id,
    job,
    person,
    move: (json) => call(recruiter, `/recruiter/submissions/${id}/status`, { method: "PUT", json }),
    plan: (json) =>
      call(recruiter, "/interviews", {
        json: { submission_id: id, scheduled_at: inDays(2), interview_type: "video", ...json },
      }),
    status: async () => (await get(recruiter, `/recruiter/submissions/${id}`)).submission.status,
    placements: async () =>
      (await get(recruiter, "/placements?limit=100")).placements.filter(({ submission_id }) => submission_id === id),
    availability: async () => (await get(recruiter, `/candidate-search/${person.id}`)).candidate.availability_status,
  };
};
const inDays = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

test("the placement follows its application: offer, hire, a wrong click, and the end", async () => {
  const { move, placements, availability } = await newApplication();
  const steps = [
    ["offered", "on_hold", "available"],
    ["hired", "active", "not_available"],
    ["final_round", "on_hold", "available"],
    ["hired", "active", "not_available"],
    ["rejected", "terminated", "available"],
    ["hired", "active", "not_available"],
  ];
  for (const [status, expected, free] of steps) {
    assert.equal((await move({ status })).status, 200);
    const [placement, ...others] = await placements();
    assert.equal(others.length, 0, `one placement after ${status}`);
    assert.equal(placement.status, expected, status);
    assert.equal(await availability(), free, status);
    if (expected !== "terminated") assert.equal(placement.termination_reason, null);
  }
});

test("a placement by hand takes over what the offer began, and there is one at a time", async () => {
  const { id, job, person, move, placements, availability } = await newApplication();
  await move({ status: "offered" });
  const placement = {
    job_id: job.id,
    candidate_id: person.id,
    submission_id: id,
    start_date: inDays(7),
    salary: 700_000,
    location: "Pune",
  };
  const record = (more) => call(recruiter, "/placements", { json: { ...placement, ...more } });
  assert.equal((await record({ commission_percentage: 250 })).status, 400);
  assert.equal((await record({ salary: -5 })).status, 400);
  assert.equal((await record()).status, 201);
  assert.equal((await record()).status, 409);
  const [{ id: placementId, status }, ...others] = await placements();
  assert.deepEqual([status, others.length], ["active", 0]);

  const end = { method: "PATCH", json: { termination_reason: "Left" } };
  await get(recruiter, `/placements/${placementId}/terminate`, end);
  assert.equal(await availability(), "available");
});

test("an interview that took place only moves an application that waits for it", async () => {
  const hold = async (application) => {
    const { interview } = (await application.plan()).body.data;
    await get(recruiter, `/interviews/${interview.id}`, { method: "PUT", json: { status: "completed" } });
    return application.status();
  };
  assert.equal(await hold(await newApplication()), "interviewed");
  const inRound = await newApplication();
  await inRound.move({ status: "technical_round" });
  assert.equal(await hold(inRound), "technical_round");
});

test("rejecting someone cancels the planned interview, once that is agreed to", async () => {
  const { id, move, plan, status } = await newApplication();
  await plan();
  const refused = await move({ status: "rejected" });
  assert.equal(refused.status, 409);
  assert.match(refused.body.message, /there is an interview on/i);
  assert.equal(await status(), "interview_scheduled");

  assert.equal((await move({ status: "rejected", cancel_interview: true })).status, 200);
  const { interviews } = await get(recruiter, `/interviews?submission_id=${id}`);
  assert.deepEqual(
    interviews.map((interview) => interview.status),
    ["cancelled"],
  );
  assert.equal((await plan()).status, 400);
});

test("three clicks plan one interview", async () => {
  const { id, plan } = await newApplication();
  await Promise.all([plan(), plan(), plan()]);
  const { interviews } = await get(recruiter, `/interviews?submission_id=${id}`);
  assert.equal(interviews.length, 1);
});
