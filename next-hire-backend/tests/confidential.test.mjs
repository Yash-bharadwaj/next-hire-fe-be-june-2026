import assert from "node:assert/strict";
import { test } from "node:test";
import { PASSWORD, startServer } from "./helpers.mjs";

/** Hiring that only some may know of, and money that only some may see. */
const { call, get, log, candidate, vendor } = await startServer({ AUTH_RATE_LIMIT_MAX: "100000" });

const put = (json) => ({ method: "PUT", json });
const post = (json = {}) => ({ method: "POST", json });

const setupKey = log().match(/set-up\?key=([\w-]+)/)[1];
const boss = await get(
  null,
  "/auth/set-up",
  post({ key: setupKey, password: PASSWORD, first_name: "Asha", last_name: "Rao", email: "boss@example.com" }),
).then(({ accessToken, user }) => ({ token: accessToken, id: user.id }));

const roleId = async (name) => (await get(boss.token, "/roles")).roles.find((role) => role.name === name).id;
const join = async (first_name, role, fields = {}) => {
  const email = `${first_name.toLowerCase()}@example.com`;
  const role_id = await roleId(role);
  const { invitation } = await get(boss.token, "/team", post({ first_name, email, role_id, ...fields }));
  const key = invitation.link.split("key=")[1];
  const accept = post({ key, password: PASSWORD, first_name, last_name: "Tester" });
  const { accessToken, user } = await get(null, "/auth/invitation/accept", accept);
  return { token: accessToken, id: user.id };
};

const lead = await join("Lena", "Team Lead");
const main = await join("Mira", "Recruiter", { manager_id: lead.id });
const member = await join("Theo", "Recruiter");
const chief = await join("Cleo", "Team Lead");
await get(boss.token, `/team/${member.id}`, put({ manager_id: chief.id }));
const colleague = await join("Olga", "Recruiter");
const hr = await join("Hana", "HR Manager");
const interviewer = await join("Ines", "Recruiter");
const visitor = { token: null };

const NAME = "Falcon Vice President";
const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
const { businessPartner: client } = await get(main.token, "/business-partners", post({ name: "Acme" }));
const makeJob = (title, more) =>
  get(
    main.token,
    "/recruiter/jobs",
    post({
      title,
      description: "Text",
      company_name: "Acme",
      location: "Remote",
      job_type: "full_time",
      status: "active",
      business_partner_id: client.id,
      required_skills: ["Strategy"],
      ...more,
    }),
  );
const job = await makeJob(NAME, { is_confidential: true, bill_rate_min: 777 });
const open = await makeJob("Analyst", { bill_rate_min: 777, bill_rate_max: 888 });
await get(main.token, `/recruiter/jobs/${job.id}/team-members`, post({ user_id: member.id, role: "recruiter" }));

const { candidate: person } = await get(
  main.token,
  "/candidate-search",
  post({ email: "vip@example.com", first_name: "Vera", last_name: "Person", expected_salary: 654321 }),
);
const source = async (id) =>
  (await get(main.token, `/recruiter/jobs/${id}/source-candidates`, post({ candidate_ids: [person.id] }))).added[0];
const submission = await source(job.id);
const openSubmission = await source(open.id);
const interviewed = { submission_id: submission.id, scheduled_at: tomorrow, interviewer_id: interviewer.id };
const { interview } = await get(main.token, "/interviews", post(interviewed));
await get(main.token, `/recruiter/submissions/${submission.id}/status`, put({ status: "hired" }));
const { placements } = await get(main.token, "/placements?limit=100");
const placement = placements.find(({ submission_id }) => submission_id === submission.id);
const task = await get(main.token, "/recruiter/tasks", post({ title: `Call about ${NAME}`, job_id: job.id }));
const later = await get(main.token, "/recruiter/tasks", post({ title: `Ask ${NAME}`, submission_id: submission.id }));

const everyone = { boss, main, member, lead, chief, colleague, hr, interviewer, candidate, vendor, visitor };
const tokenOf = (one) => (typeof one === "string" ? one : one.token);

test("a confidential job opens for the people on it and administrators, and isn't there for anyone else", async () => {
  for (const [path, allowed, options] of [
    [`/recruiter/jobs/${job.id}`, ["boss", "main", "member"]],
    [`/jobs/${job.id}`, ["boss", "main", "member"]],
    [`/jobs/${job.id}/public`, []],
    [`/recruiter/jobs/${job.id}/submissions`, ["boss", "main", "member"]],
    [`/recruiter/jobs/${job.id}/team-members`, ["boss", "main", "member"]],
    [`/recruiter/jobs/${job.id}/profitability`, ["boss", "main", "member"]],
    [`/submissions/job/${job.id}`, ["boss", "main", "member"]],
    [`/submissions/${submission.id}`, ["boss", "main", "member"]],
    [`/interviews/${interview.id}`, ["boss", "main", "member", "interviewer"]],
    [`/placements/${placement.id}`, ["boss", "main"]],
    [`/recruiter/tasks?job_id=${job.id}`, ["boss", "main", "member"]],
    [`/recruiter/tasks?submission_id=${submission.id}`, ["boss", "main", "member"]],
    [`/recruiter/tasks/${task.id}`, ["boss", "main", "member"], put({ priority: "high" })],
    [`/recruiter/tasks/${later.id}`, ["boss", "main", "member"], put({ priority: "high" })],
    [`/recruiter/jobs/${job.id}`, ["boss", "main", "member"], put({ location: "Pune" })],
    [`/interviews/${interview.id}/notes`, ["boss", "main", "interviewer"], post({ title: "t", content: "x" })],
    [`/candidate/jobs/${job.id}`, []],
    [`/vendor/jobs/${job.id}`, []],
  ]) {
    for (const [name, one] of Object.entries(everyone)) {
      if (path.endsWith("/notes") && name === "member") continue;
      const { status } = await call(tokenOf(one), path, options);
      const opened = status < 300;
      assert.equal(opened, allowed.includes(name), `${name} ${options?.method ?? "GET"} ${path}: ${status}`);
      // "Not allowed" would tell a team member that there is something.
      const isTeam = !["candidate", "vendor", "visitor"].includes(name);
      const forOthers = /^\/(candidate|vendor)\//.test(path);
      const isReadOnly = name === "hr" && status === 403 && options;
      if (!opened && isTeam && !forOthers && name !== "member" && !isReadOnly) {
        assert.equal(status, 404, `${name} ${path}: ${status}`);
      }
    }
  }
});

test("no list, search, count or page of a client gives it away", async () => {
  const lists = [
    "/recruiter/jobs?limit=100",
    "/recruiter/jobs/export",
    "/recruiter/jobs?search=Falcon",
    "/jobs?search=Falcon",
    "/jobs?limit=100",
    "/submissions?limit=100",
    "/interviews?limit=100",
    "/placements?limit=100",
    "/recruiter/tasks?limit=100",
    `/recruiter/tasks?business_partner_id=${client.id}`,
    "/dashboard/activity",
    "/dashboard/stats",
    `/business-partners/${client.id}/jobs`,
    `/business-partners/${client.id}/activity`,
    `/candidate-search/${person.id}`,
    `/emails/receivers/${person.id}`,
    `/recruiter/submissions/${openSubmission.id}/related-jobs`,
    "/candidate/jobs?limit=100",
    "/vendor/jobs?limit=100",
  ];
  for (const name of ["lead", "chief", "colleague", "hr", "candidate", "vendor", "visitor"]) {
    if (name === "chief") continue; // leads somebody who is on the job, which doesn't make them part of it
    for (const path of lists) {
      const { text } = await call(tokenOf(everyone[name]), path);
      for (const trace of ["Falcon", job.id, submission.id]) assert(!text.includes(trace), `${name} ${path}: ${trace}`);
    }
  }
  // Those who may know do find it.
  for (const path of [
    "/recruiter/jobs?search=Falcon",
    `/candidate-search/${person.id}`,
    "/recruiter/tasks?limit=100",
  ]) {
    for (const name of ["boss", "main"]) assert.match((await call(everyone[name].token, path)).text, /Falcon/, path);
  }
  assert.match((await call(member.token, "/recruiter/jobs")).text, /Falcon/);
  assert.doesNotMatch((await call(chief.token, "/recruiter/jobs")).text, /Falcon/);
  assert.match((await call(interviewer.token, "/interviews")).text, new RegExp(interview.id));
});

test("numbers add up to what someone can see", async () => {
  const page = `/business-partners/${client.id}/detail-stats`;
  const seen = async ({ token }) => {
    const stats = await get(token, page);
    const { other_submissions } = await get(token, `/candidate-search/${person.id}`);
    const { candidates } = await get(token, "/candidate-search/search?limit=100");
    const { submissions_count } = candidates.find(({ id }) => id === person.id);
    return [stats.totalJobs, stats.totalPlacements, other_submissions, submissions_count];
  };
  assert.deepEqual(await seen(boss), [2, 1, 0, 2]);
  assert.deepEqual(await seen(main), [2, 1, 0, 2]);
  assert.deepEqual(await seen(lead), [1, 0, 0, 1]);
  assert.equal((await get(colleague.token, `/candidate-search/${person.id}`)).other_submissions, 1);
  const total = async ({ token }) => (await get(token, "/recruiter/jobs/stats")).myJobs;
  assert.equal((await total(main)) - (await total(lead)), 1);
});

test("only the people on a job and administrators decide that it is confidential", async () => {
  const path = `/recruiter/jobs/${open.id}`;
  const by = (one, is_confidential) => call(one.token, path, put({ is_confidential }));
  assert.equal((await by(lead, true)).status, 403);
  await get(lead.token, path, put({ is_confidential: false, location: "Goa" }));
  assert.equal((await by(main, "yes")).status, 400);
  assert.equal((await by(main, true)).status, 200);
  assert.equal((await call(lead.token, path)).status, 404);
  assert.equal((await call(null, `/jobs/${open.id}/public`)).status, 404);
  assert.equal((await by(boss, false)).status, 200);
  assert.equal((await call(lead.token, path)).status, 200);
});

test("a candidate who is already part of it keeps seeing it", async () => {
  const applied = await makeJob("Director of Hawks", {});
  await get(candidate, `/candidate/jobs/${applied.id}/apply`, post({ cover_letter: "Hello" }));
  await get(main.token, `/recruiter/jobs/${applied.id}`, put({ is_confidential: true }));
  assert.equal((await call(candidate, `/candidate/jobs/${applied.id}`)).status, 200);
  assert.match((await call(candidate, "/candidate/submissions")).text, /Director of Hawks/);
  assert.doesNotMatch((await call(candidate, "/candidate/jobs?limit=100&search=Hawks")).text, /Hawks/);
});

test("rates and pay are for the roles that show them", async () => {
  const permissions = ["jobs.edit", "candidates.edit", "submissions.view", "placements.view"];
  const { id: role_id } = await get(boss.token, "/roles", post({ name: "Coordinator", reach: "all", permissions }));
  const helper = await join("Cora", "Coordinator");
  const jobPath = `/recruiter/jobs/${open.id}`;
  for (const path of [jobPath, "/recruiter/jobs?limit=100", `/candidate-search/${person.id}`, "/placements"]) {
    const { status, text } = await call(helper.token, path);
    assert.equal(status, 200, path);
    assert.doesNotMatch(text, /[:"](777|654321)|"(bill_rate_min|expected_salary|salary|commission_amount)"/, path);
  }
  assert.equal((await call(helper.token, `${jobPath}/profitability`)).status, 403);
  assert.equal((await call(helper.token, `${jobPath}/profitability`, put({ revenue: 5 }))).status, 403);
  // An order would tell who earns more.
  for (const path of ["/candidate-search/search?sort_by=salary", "/placements?sort_by=commission_amount"]) {
    assert.equal((await call(helper.token, path)).status, 400, path);
    assert.equal((await call(main.token, path)).status, 200, path);
  }
  // What they can't see isn't erased when they save.
  await get(helper.token, jobPath, put({ location: "Delhi", bill_rate_min: null }));
  const { job: saved } = await get(main.token, jobPath);
  assert.deepEqual([saved.location, Number(saved.bill_rate_min)], ["Delhi", 777]);

  // With the right, the needs come along.
  const placing = { name: "Coordinator", reach: "all", permissions: ["placements.edit"] };
  await get(boss.token, `/roles/${role_id}`, put(placing));
  const { roles } = await get(boss.token, "/roles");
  assert.deepEqual(roles.find(({ id }) => id === role_id).permissions, [
    "placements.view",
    "placements.edit",
    "pay.view",
  ]);
});

test("whoever passes on someone's work is told about confidential jobs they can't pass on", async () => {
  const { open_work } = await get(hr.token, `/team/${main.id}`);
  assert.equal(open_work.hidden_jobs, 2);
  await get(hr.token, `/team/${main.id}/deactivate`, post({ work_to: colleague.id, with_placements: true }));
  assert.equal((await call(colleague.token, `/recruiter/jobs/${job.id}`)).status, 404);
  assert.equal((await call(colleague.token, `/recruiter/jobs/${open.id}`)).status, 200);
  // It stays where an administrator finds it.
  assert.equal((await call(boss.token, `/recruiter/jobs/${job.id}`)).status, 200);
});
