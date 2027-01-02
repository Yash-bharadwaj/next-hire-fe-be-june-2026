import assert from "node:assert/strict";
import { test } from "node:test";
import { startServer } from "./helpers.mjs";

/**
 * Companies share the app and its tables, but not what they do in it. That no
 * route shows a record of another company is tested in routes.test.mjs. Here is
 * what a company starts with, and what happens where two of them meet.
 */
const { call, get, newAccount, newCompany, restart, runSql, runsOf, recruiter, candidate } = await startServer();
const post = (json) => ({ method: "POST", json });
const put = (json) => ({ method: "PUT", json });
const refusal = async (...request) => {
  const { status, body } = await call(...request);
  return `${status} ${body.message}`;
};

const boss = await newAccount("recruiter");
await runSql(
  `UPDATE recruiters SET role_id = (SELECT id FROM team_roles WHERE is_administrator
     AND company_id = (SELECT id FROM companies WHERE is_host)) WHERE user_id = ?`,
  [boss.user.id],
);
const [north, south] = [await newCompany("owner@north.example.com"), await newCompany("owner@south.example.com")];

const newJob = (token, more = {}) =>
  get(
    token,
    "/recruiter/jobs",
    post({
      title: "Cook",
      description: "Cooking",
      company_name: "Diner",
      location: "Pune",
      job_type: "full_time",
      status: "active",
      ...more,
    }),
  );
const addCandidate = async (token, first_name, more = {}) =>
  (
    await get(
      token,
      "/candidate-search",
      post({ email: `${first_name.toLowerCase()}@example.com`, first_name, last_name: "Person", ...more }),
    )
  ).candidate;
const names = async (token) =>
  (await get(token, "/candidate-search/search?limit=100")).candidates.map(({ first_name }) => first_name).toSorted();
const roleNamed = async (token, name) => (await get(token, "/roles")).roles.find((role) => role.name === name);
const invite = async (token, email, role = "Recruiter") => {
  const { id: role_id } = await roleNamed(token, role);
  const { invitation } = await get(token, "/team", post({ first_name: "Ina", email, role_id }));
  const key = invitation.link.split("key=")[1];
  const joined = await get(
    null,
    "/auth/invitation/accept",
    post({ key, password: "Password@123", first_name: "Ina", last_name: "Vited" }),
  );
  return { token: joined.accessToken, user: joined.user };
};

test("a new company starts empty, with its founder as the administrator", async () => {
  const { user } = await get(north.token, "/auth/me");
  assert.equal(user.team_role, "Administrator");
  assert.equal(north.user.team_role, "Administrator", "from the first moment");
  assert.ok(user.may.includes("team.manage") && user.may.includes("ai.manage"));
  assert.ok(!user.may.includes("company.manage") && !user.may.includes("demo.open"));

  for (const [path, key] of [
    ["/candidate-search/search", "candidates"],
    ["/recruiter/jobs", "jobs"],
    ["/jobs", "jobs"],
    ["/submissions", "submissions"],
    ["/interviews", "interviews"],
    ["/placements", "placements"],
    ["/business-partners", "businessPartners"],
    ["/recruiter/tasks", "tasks"],
    ["/tickets", "tickets"],
    ["/departments", "departments"],
  ]) {
    assert.deepEqual((await get(north.token, path))[key], [], path);
  }
  const { overview } = await get(north.token, "/dashboard/stats");
  assert.ok(
    Object.values(overview).every((value) => !value || value === "USD"),
    JSON.stringify(overview),
  );
  const stats = await get(north.token, "/candidate-search/stats");
  assert.ok(Object.values(stats).every((value) => !value));

  const { people } = await get(north.token, "/team");
  assert.deepEqual(
    people.map(({ email }) => email),
    [north.email],
  );
  assert.deepEqual((await get(north.token, "/recruiter/team")).members.length, 1);
  const { roles, permissions } = await get(north.token, "/roles");
  assert.ok(
    roles.length >= 6 && roles.every(({ people: count, name }) => count === (name === "Administrator" ? 1 : 0)),
  );
  assert.ok(!permissions.some(({ key }) => key === "companies.manage"));
});

test("each company names its roles and departments as it likes, and changes only its own", async () => {
  for (const { token } of [north, south, boss]) await get(token, "/departments", post({ name: "Sales" }));
  assert.match(await refusal(north.token, "/departments", post({ name: "sales" })), /^409 There is already one/);
  const theirs = (await get(south.token, "/departments")).departments[0];
  assert.match(await refusal(north.token, `/departments/${theirs.id}`, put({ name: "Mine" })), /^404/);

  const lead = await roleNamed(south.token, "Team Lead");
  const change = { name: "Mine", reach: "own", permissions: ["jobs.view"] };
  assert.match(await refusal(north.token, `/roles/${lead.id}`, put(change)), /^404/);
  // Neither can their role or department be given to somebody here.
  const person = { first_name: "Ina", email: "nobody@example.com" };
  assert.match(await refusal(north.token, "/team", post({ ...person, role_id: lead.id })), /^4\d\d /);
  const { id: role_id } = await roleNamed(north.token, "Recruiter");
  assert.match(
    await refusal(north.token, "/team", post({ ...person, role_id, department_id: theirs.id })),
    /^409 This department no longer exists/,
  );
  // Another default role there changes nothing here.
  const { id } = await roleNamed(south.token, "Interviewer");
  const usual = { name: "Interviewer", reach: "own", permissions: ["interviews.view"], is_default: true };
  await get(south.token, `/roles/${id}`, put(usual));
  assert.equal((await roleNamed(north.token, "Recruiter")).is_default, true);
  assert.equal((await roleNamed(boss.token, "Recruiter")).is_default, true);
});

test("whoever is invited works in that company, and nobody can be invited twice", async () => {
  const helper = await invite(north.token, "helper@north.example.com");
  assert.equal(helper.user.team_role, "Recruiter");
  const job = await newJob(helper.token, { title: "North Cook" });
  const seen = async ({ token }) => (await get(token, "/recruiter/jobs?limit=100")).jobs.map(({ id }) => id);
  assert.deepEqual(await seen(north), [job.id]);
  assert.deepEqual(await seen(south), []);
  assert.ok(!(await seen(boss)).includes(job.id), "whoever runs the app doesn't look into it either");
  // It is open to all who look for a job.
  assert.ok((await get(null, "/jobs?limit=100")).jobs.some(({ id }) => id === job.id));

  const { id: role_id } = await roleNamed(south.token, "Recruiter");
  assert.match(
    await refusal(south.token, "/team", post({ first_name: "Ina", email: helper.user.email, role_id })),
    /^409 helper@north.example.com already has an account with another company/,
  );
  // Nor can someone from elsewhere be put on a job.
  assert.match(await refusal(south.token, "/recruiter/jobs", post({ title: "x" })), /^400/);
  const own = await newJob(south.token);
  for (const field of ["assigned_to", "primary_recruiter_id"]) {
    const reply = await refusal(south.token, `/recruiter/jobs/${own.id}`, put({ [field]: helper.user.id }));
    assert.match(reply, /^400 Only a recruiter/, field);
  }
});

test("a candidate is known to the company that added them, and to those they apply to", async () => {
  const nora = await addCandidate(north.token, "Nora");
  await get(north.token, `/candidate-search/${nora.id}`, put({ rating: 4.5 }));
  assert.deepEqual(await names(north.token), ["Nora"]);
  assert.deepEqual(await names(south.token), []);
  assert.ok(!(await names(recruiter)).includes("Nora"));
  assert.match(
    await refusal(south.token, "/candidate-search", post({ email: "nora@example.com", first_name: "Nora" })),
    /^409 Someone with this email address already has an account\. They appear/,
  );

  // Someone who signed up on their own is for whoever runs the app, until they apply.
  const sam = await newAccount("candidate", "sam@example.com");
  await get(sam.token, "/candidate/profile", put({ first_name: "Sam", last_name: "Self" }));
  assert.ok((await names(recruiter)).includes("Sam"));
  assert.deepEqual(await names(south.token), []);
  const job = await newJob(south.token, { title: "South Cook" });
  await get(sam.token, `/candidate/jobs/${job.id}/apply`, post({}));
  assert.deepEqual(await names(south.token), ["Sam"]);
  assert.deepEqual(await names(north.token), ["Nora"]);

  // They read the profile, which is Sam's own.
  const [{ id, may }] = (await get(south.token, "/candidate-search/search")).candidates;
  assert.deepEqual(may, []);
  const edit = put({ first_name: "Samuel" });
  assert.match(await refusal(south.token, `/candidate-search/${id}`, edit), /^403/);
  assert.match(await refusal(south.token, `/candidate-search/${id}`, { method: "DELETE" }), /^403/);
  assert.match(await refusal(north.token, `/candidate-search/${id}`, edit), /^404/);
});

test("two companies with the same candidate see their own side of it", async () => {
  // Added by one company, and now they use their account and apply to another.
  const owner = "tara@example.com";
  const tara = await addCandidate(north.token, "Tara");
  await get(north.token, `/candidate-search/${tara.id}`, put({ rating: 5 }));
  await runSql("UPDATE users SET email_verified = ? WHERE email = ?", [false, owner]);
  const { signupToken } = await get(
    null,
    "/auth/signup",
    post({ email: owner, password: "Password@123", role: "candidate", first_name: "Tara", last_name: "Person" }),
  );
  const { accessToken } = await get(null, "/auth/verify-otp", post({ email: owner, otp: "123456", signupToken }));
  const [here, there] = [
    await newJob(north.token, { title: "North Baker" }),
    await newJob(south.token, { title: "South Baker" }),
  ];
  for (const { id } of [here, there]) await get(accessToken, `/candidate/jobs/${id}/apply`, post({}));

  const fromSouth = await get(south.token, `/candidate-search/${tara.id}`);
  assert.deepEqual(
    [fromSouth.submissions.map(({ job }) => job.title), fromSouth.other_submissions, fromSouth.candidate.rating],
    [["South Baker"], 0, undefined],
  );
  const inList = (await get(south.token, "/candidate-search/search?search=tara")).candidates[0];
  assert.deepEqual([inList.submissions_count, "rating" in inList, "company_id" in inList], [1, false, false]);
  assert.equal((await get(south.token, "/candidate-search/stats")).avgRating, null);
  const fromNorth = await get(north.token, `/candidate-search/${tara.id}`);
  assert.deepEqual(
    [fromNorth.submissions.map(({ job }) => job.title), Number(fromNorth.candidate.rating)],
    [["North Baker"], 5],
  );
  // Each counts its own placements. Whether somebody is free follows from all of them.
  const place = async ({ token }, { submissions }) => {
    await get(token, `/recruiter/submissions/${submissions[0].id}/status`, put({ status: "offered" }));
    const { placements } = await get(token, "/placements");
    const path = `/placements/${placements.find(({ candidate_id }) => candidate_id === tara.id).id}`;
    await get(token, path, put({ status: "active" }));
    return path;
  };
  const placed = async ({ token }) => (await get(token, "/candidate-search/stats")).placedCount;
  const isFree = async () =>
    (await get(north.token, `/candidate-search/${tara.id}`)).candidate.availability_status === "available";
  const inSouth = await place(south, fromSouth);
  assert.deepEqual([await placed(south), await placed(north), await isFree()], [1, 0, false]);
  const inNorth = await place(north, fromNorth);
  await get(south.token, inSouth, put({ status: "completed" }));
  assert.equal(await isFree(), false);
  await get(north.token, inNorth, put({ status: "completed" }));
  assert.equal(await isFree(), true);
});

test("an event reacts to the records of its own company", async () => {
  const events = [];
  for (const { token } of [north, south]) {
    const { automation } = await get(
      token,
      "/automations",
      post({
        name: "New candidate",
        event_type: "candidate.created",
        is_active: true,
        actions: [{ kind: "notice", to: "me", title: "{{candidate.first_name}}" }],
      }),
    );
    events.push({ token, id: automation.id });
  }
  await addCandidate(south.token, "Vera");
  const [ofNorth, ofSouth] = events;
  let runs = [];
  for (let attempt = 0; attempt < 100 && runs[0]?.status !== "done"; attempt++) {
    runs = await runsOf(ofSouth.token, ofSouth.id);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(runs[0]?.status, "done");
  assert.deepEqual(await runsOf(ofNorth.token, ofNorth.id), []);
});

test("colleagues share events, and nobody else sees them", async () => {
  const helper = await invite(south.token, "helper@south.example.com");
  const { automations } = await get(south.token, "/automations");
  await get(south.token, `/automations/${automations[0].id}`, put({ ...automations[0], is_shared: true }));
  assert.equal((await get(helper.token, "/automations/shared")).shared.length, 1);
  assert.deepEqual((await get(north.token, "/automations/shared")).shared, []);
  const copy = `/automations/${automations[0].id}/copy`;
  assert.match(await refusal(north.token, copy, post({})), /^404/);
});

test("a ticket stays in the company, and those of candidates go to whoever runs the app", async () => {
  const ticket = { title: "Help", description: "Please", category: "Other" };
  const { ticket: ofSouth } = await get(south.token, "/tickets", post({ ...ticket, title: "South" }));
  const { ticket: ofCandidate } = await get(candidate, "/tickets", post({ ...ticket, title: "Candidate" }));
  const seen = async (token) => (await get(token, "/tickets")).tickets.map(({ title }) => title);
  assert.deepEqual(await seen(south.token), ["South"]);
  assert.deepEqual(await seen(north.token), []);
  assert.ok((await seen(recruiter)).includes("Candidate") && !(await seen(recruiter)).includes("South"));
  assert.match(await refusal(north.token, `/tickets/${ofSouth.id}`, put({ status: "closed" })), /^404/);
  assert.match(await refusal(north.token, `/tickets/${ofSouth.id}`), /^404/);
  assert.match(await refusal(south.token, `/tickets/${ofCandidate.id}`, put({ status: "closed" })), /^404/);
});

/** What the updates after "separate companies" add to tables that were there before. */
const ADDED_LATER = {
  companies: "industry size website phone country state city address postal_code tax_id placement_types",
  recruiters: "company_details",
  ai_settings: "default_model default_backup",
  jobs: "client_job_id salary_period tax_terms payment_terms expenses_paid spoken_languages documents_required",
};

test("the update gives every record to the company of whoever made it", async () => {
  const seen = async () =>
    Promise.all(
      [recruiter, boss.token, north.token, south.token].map(async (token) => [
        (await get(token, "/recruiter/jobs?limit=100")).jobs.map(({ title }) => title).toSorted(),
        await names(token),
      ]),
    );
  const before = await seen();

  // As it was before: one set of roles for everyone, and nothing that says whose a record is.
  const host = "(SELECT id FROM companies WHERE is_host)";
  await runSql(`UPDATE recruiters SET department_id = NULL, role_id =
    (SELECT id FROM team_roles WHERE name = 'Recruiter' AND company_id = ${host}) WHERE company_id <> ${host}`);
  await runSql(`DELETE FROM team_roles WHERE company_id <> ${host}`);
  await runSql(`DELETE FROM departments WHERE company_id <> ${host}`);
  for (const table of ["jobs", "business_partners", "candidates", "team_roles", "departments"]) {
    await runSql(`UPDATE ${table} SET company_id = NULL`);
  }
  // Somebody of another company was in a department of this one, and had their manager here.
  await runSql(
    `UPDATE recruiters SET manager_id = ?, department_id = (SELECT id FROM departments LIMIT 1) WHERE user_id = ?`,
    [boss.user.id, north.user.id],
  );
  // Nothing that a later update adds is there either, so each of them has to do with what it finds.
  await runSql("DROP INDEX jobs_client_job_id");
  // Answers of agents stood in another table, and only about clients.
  const { template: agent } = await get(
    north.token,
    "/automation-templates",
    post({
      kind: "agent",
      module: "client",
      name: "News",
      content: {
        instructions: "Look",
        shown_in: "whats_new",
        answers: [{ key: "news", label: "News", type: "text" }],
      },
    }),
  );
  const { businessPartner: client } = await get(
    north.token,
    "/business-partners",
    post({ name: "Kept", is_client: true }),
  );
  const moment = process.env.TEST_POSTGRES_URL ? "TIMESTAMP WITH TIME ZONE" : "DATETIME";
  await runSql("DROP TABLE record_reports");
  await runSql(
    `CREATE TABLE agent_reports (id UUID PRIMARY KEY, agent_id UUID, business_partner_id UUID, status VARCHAR(10),
       answers JSON, web JSON, problem VARCHAR(30), ai JSON, ms INTEGER, created_at ${moment})`,
  );
  await runSql("INSERT INTO agent_reports VALUES (?, ?, ?, 'done', ?, NULL, NULL, '[]', 5, ?)", [
    agent.id,
    agent.id,
    client.id,
    JSON.stringify([{ name: "News", value: "From before" }]),
    "2026-12-28 10:00:00.000 +00:00",
  ]);
  for (const [table, columns] of Object.entries(ADDED_LATER)) {
    for (const column of columns.split(" ")) await runSql(`ALTER TABLE ${table} DROP COLUMN ${column}`);
  }
  await runSql("DELETE FROM schema_migrations WHERE id >= '0031'");
  await restart();

  assert.deepEqual(await seen(), before);
  const { reports } = await get(north.token, `/agent-reports/client/${client.id}`);
  assert.deepEqual(
    reports.map(({ answers }) => answers[0].value),
    ["From before"],
  );
  assert.equal((await get(north.token, "/auth/me")).user.team_role, "Administrator");
  assert.equal((await get(boss.token, "/auth/me")).user.team_role, "Administrator");
  const founder = (await get(north.token, "/team")).people.find(({ email }) => email === north.email);
  assert.deepEqual([founder.manager, founder.department], [null, null]);
  const { people } = await get(south.token, "/team");
  assert.equal(people.find(({ email }) => email === "helper@south.example.com").role.name, "Recruiter");
  assert.deepEqual((await get(north.token, "/departments")).departments, []);
  assert.equal((await get(boss.token, "/departments")).departments.length, 1);
});

test("whoever signed up instead of being invited can be moved, with what they had", async () => {
  const stray = await newCompany("stray@example.com");
  const job = await newJob(stray.token, { title: "Stray" });
  await addCandidate(stray.token, "Stella");
  await get(stray.token, "/departments", post({ name: "Alone" }));
  const { companies } = await get(boss.token, "/companies");
  const idOf = ({ email }) => companies.find(({ people }) => people.some((one) => one.email === email)).id;
  await get(boss.token, `/companies/${idOf(south)}/people`, post({ user_id: stray.user.id }));

  const { user } = await get(stray.token, "/auth/me");
  assert.equal(user.team_role, "Recruiter", "the default role there, and not an administrator any more");
  assert.ok((await get(south.token, "/recruiter/jobs?limit=100")).jobs.some(({ id }) => id === job.id));
  assert.ok((await names(south.token)).includes("Stella"));
  assert.ok((await get(south.token, "/team")).people.some(({ email }) => email === stray.email));
  assert.equal(
    (await get(boss.token, "/companies")).companies.some(({ id }) => id === idOf(stray)),
    false,
  );

  // Whoever isn't alone leaves everything where it is.
  const { people } = await get(north.token, "/team");
  const helper = people.find(({ email }) => email === "helper@north.example.com");
  await get(boss.token, `/companies/${idOf(south)}/people`, post({ user_id: helper.id }));
  const ofNorth = (await get(north.token, "/recruiter/jobs?limit=100")).jobs.find(
    ({ title }) => title === "North Cook",
  );
  assert.equal(ofNorth.creator?.recruiterProfile?.first_name ?? "Ina", "Ina");
  assert.ok(!(await get(south.token, "/recruiter/jobs?limit=100")).jobs.some(({ id }) => id === ofNorth.id));
});
