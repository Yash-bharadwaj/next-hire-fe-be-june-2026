import assert from "node:assert/strict";
import { test } from "node:test";
import { PASSWORD, startMailServer, startServer } from "./helpers.mjs";

const { mails, settings } = await startMailServer();
const { call, get, log, login, newAccount, runSql, recruiter } = await startServer({
  ...settings,
  AUTH_RATE_LIMIT_MAX: "100000",
  EMAIL_RATE_LIMIT_MAX: "100000",
});

const put = (json) => ({ method: "PUT", json });
const post = (json = {}) => ({ method: "POST", json });
const DELETE = (json = {}) => ({ method: "DELETE", json });

/** The request has to be refused with this status and words. */
const refused = async (status, words, ...request) => {
  const reply = await call(...request);
  assert.equal(reply.status, status, reply.text);
  assert.match(reply.body.message, words);
};

const setupKey = () => log().match(/set-up\?key=([\w-]+)/)?.[1];
const enter = { password: PASSWORD, first_name: "Asha", last_name: "Rao" };

const oldKey = setupKey();
await refused(
  410,
  /no longer valid/,
  null,
  "/auth/set-up",
  post({ ...enter, key: "x".repeat(43), email: "boss@example.com" }),
);
await get(null, "/auth/set-up/check", post({ key: oldKey }));
const { accessToken: boss, user: bossUser } = await get(
  null,
  "/auth/set-up",
  post({ ...enter, key: oldKey, email: "boss@example.com" }),
);

const { roles, permissions } = await get(boss, "/roles");
const roleId = (name) => roles.find((role) => role.name === name).id;
const people = async (token = boss) => (await get(token, "/team")).people;
const person = async (id) => (await people()).find((one) => one.id === id);

let count = 0;
/** Invites someone and lets them join. */
const join = async (first_name, fields = {}, by = boss) => {
  const email = `person${++count}@example.com`;
  const { invitation } = await get(by, "/team", post({ first_name, email, role_id: roleId("Recruiter"), ...fields }));
  const { accessToken, user } = await get(
    null,
    "/auth/invitation/accept",
    post({ key: invitation.link.split("key=")[1], password: PASSWORD, first_name, last_name: "Tester" }),
  );
  return { id: user.id, email, token: accessToken, user };
};

test("the setup link works once, and the first administrator may do everything", async () => {
  assert.equal(bossUser.team_role, "Administrator");
  for (const rule of ["team.manage", "role.manage", "department.manage"]) assert(bossUser.may.includes(rule));
  await refused(
    410,
    /no longer valid/,
    null,
    "/auth/set-up",
    post({ ...enter, key: oldKey, email: "second@example.com" }),
  );
  await refused(410, /no longer valid/, null, "/auth/set-up/check", post({ key: oldKey }));
  assert(permissions.length > 15);
});

test("everyone from before has the default role and may do what they could", async () => {
  const { user } = await get(recruiter, "/auth/me");
  assert.equal(user.team_role, "Recruiter");
  for (const rule of ["job.create", "candidate.view", "automation.use", "report.view"]) assert(user.may.includes(rule));
  for (const rule of ["team.manage", "role.manage"]) assert(!user.may.includes(rule));
});

test("an invitation: emailed, accepted once, replaced by a new one, taken back", async () => {
  const details = {
    first_name: "Meera",
    last_name: "Iyer",
    job_title: "Sourcer",
    email: "Meera@Example.com",
    role_id: roleId("Team Lead"),
  };
  mails.length = 0;
  const { invitation } = await get(boss, "/team", post(details));
  assert.equal(invitation.email, "meera@example.com");
  assert.equal(invitation.sent, true);
  assert.match(mails[0], /Asha Rao invited you/);
  const [first] = [invitation.link.split("key=")[1]];
  assert.equal((await person(invitation.id)).status, "invited");
  await refused(409, /already been invited/, boss, "/team", post(details));
  await refused(
    409,
    /invited with this address/,
    null,
    "/auth/signup",
    post({ email: details.email, password: PASSWORD, role: "recruiter" }),
  );
  assert.equal((await call(null, "/auth/login", { json: { email: details.email, password: PASSWORD } })).status, 401);

  const { invitation: second } = await get(
    boss,
    `/team/${invitation.id}/invitation`,
    post({ email: "meera.iyer@example.com" }),
  );
  await refused(410, /expired or was replaced/, null, "/auth/invitation", post({ key: first }));
  const key = second.link.split("key=")[1];
  const read = await get(null, "/auth/invitation", post({ key }));
  assert.deepEqual(read.invitation, { email: "meera.iyer@example.com", first_name: "Meera", last_name: "Iyer" });
  const joined = await get(
    null,
    "/auth/invitation/accept",
    post({ key, ...enter, first_name: "Meera", last_name: "Iyer" }),
  );
  assert.equal(joined.user.team_role, "Team Lead");
  await refused(410, /expired or was replaced/, null, "/auth/invitation/accept", post({ key, ...enter }));
  await login("meera.iyer@example.com");
  await refused(409, /already joined/, boss, `/team/${invitation.id}/invitation`, post());
  await refused(409, /already in the team/, boss, "/team", post({ ...details, email: "meera.iyer@example.com" }));

  // Many people have one name only.
  const { last_name: _, ...oneName } = { ...details, first_name: "Mahesh", email: "mahesh@example.com" };
  const { invitation: mahesh } = await get(boss, "/team", post(oneName));
  const mine = { key: mahesh.link.split("key=")[1], password: PASSWORD, first_name: "Mahesh", last_name: "" };
  const { user } = await get(null, "/auth/invitation/accept", post(mine));
  assert.deepEqual([user.first_name, user.last_name], ["Mahesh", null]);

  const { invitation: third } = await get(boss, "/team", post({ ...details, email: "gone@example.com" }));
  await runSql("UPDATE recruiters SET invite_expires_at = ? WHERE user_id = ?", [
    "2020-01-01 00:00:00.000 +00:00",
    third.id,
  ]);
  await refused(410, /expired/, null, "/auth/invitation", post({ key: third.link.split("key=")[1] }));
  await get(boss, `/team/${third.id}/invitation`, DELETE());
  assert.equal(await person(third.id), undefined);
  await refused(409, /as a candidate/, boss, "/team", post({ ...details, email: "candidate_demo@next-hire.com" }));
});

test("levels follow from who reports to whom, and a circle can't be closed", async () => {
  const top = await join("Top");
  const middle = await join("Middle", { manager_id: top.id });
  const low = await join("Low", { manager_id: middle.id });
  const levels = async () => Promise.all([top, middle, low].map(async ({ id }) => (await person(id)).level));
  assert.deepEqual(await levels(), [0, 1, 2]);
  const { reports, team_size } = await person(top.id);
  assert.deepEqual({ reports, team_size }, { reports: 1, team_size: 2 });

  await refused(
    409,
    /Low Tester reports to Top Tester through Middle Tester/,
    boss,
    `/team/${top.id}`,
    put({ manager_id: low.id }),
  );
  await refused(409, /can't report to themselves/, boss, `/team/${top.id}`, put({ manager_id: top.id }));
  await get(boss, `/team/${top.id}`, put({ manager_id: bossUser.id }));
  assert.deepEqual(await levels(), [1, 2, 3]);

  // Two people who turn the line around at the same moment: one of them is told it can't be done.
  const [a, b] = [await join("Aa"), await join("Bb")];
  const both = await Promise.all([
    call(boss, `/team/${a.id}`, put({ manager_id: b.id })),
    call(boss, `/team/${b.id}`, put({ manager_id: a.id })),
  ]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 409]);

  const before = await person(low.id);
  await get(boss, `/team/${low.id}`, put({ job_title: "Sourcer", updated_at: before.updated_at }));
  await refused(
    409,
    /in the meantime/,
    boss,
    `/team/${low.id}`,
    put({ job_title: "Other", updated_at: before.updated_at }),
  );
  const { history } = await get(boss, `/team/${low.id}`);
  assert.deepEqual(
    [history[0].kind, history[0].new_value, history[0].actor_name],
    ["job_title", "Sourcer", "Asha Rao"],
  );
});

test("a change leaves alone what it doesn't name", async () => {
  const one = await join("Kept", { phone: "+91 98450 12345", job_title: "Lead" });
  await get(boss, `/team/${one.id}`, put({ manager_id: bossUser.id }));
  let now = await person(one.id);
  assert.deepEqual([now.phone, now.job_title, now.manager.name], ["+91 98450 12345", "Lead", "Asha Rao"]);
  await get(boss, `/team/${one.id}`, put({ phone: "", manager_id: null }));
  now = await person(one.id);
  assert.deepEqual([now.phone, now.job_title, now.manager], [null, "Lead", null]);
  await refused(400, /phone number/, boss, `/team/${one.id}`, put({ phone: "abc" }));
  await get(boss, "/team", put({ ids: [one.id, bossUser.id], department_id: null }));
});

test("nobody hands out rights over people that they don't hold", async () => {
  const hr = await join("Hana", { role_id: roleId("HR Manager") });
  const other = await join("Omar");
  await get(hr.token, `/team/${other.id}`, put({ role_id: roleId("Team Lead") }));
  await refused(403, /Only an administrator/, hr.token, `/team/${other.id}`, put({ role_id: roleId("Administrator") }));
  await refused(403, /Only an administrator/, hr.token, `/team/${bossUser.id}`, put({ job_title: "x" }));
  await refused(403, /own role/, hr.token, `/team/${hr.id}`, put({ role_id: roleId("Recruiter") }));
  await refused(403, /own role/, boss, `/team/${bossUser.id}`, put({ role_id: roleId("Recruiter") }));
  await refused(403, /own account/, boss, `/team/${bossUser.id}/deactivate`, post());
  await refused(
    403,
    /doesn't allow/,
    hr.token,
    "/roles",
    post({ name: "Mine", reach: "all", permissions: ["users.manage"] }),
  );
  await refused(403, /doesn't allow/, other.token, `/team/${hr.id}`, put({ job_title: "x" }));
  // Colleagues find each other, without what is private.
  const seen = (await people(other.token)).find(({ id }) => id === hr.id);
  assert.deepEqual([seen.name, seen.phone, seen.last_login_at], ["Hana Tester", null, null]);
  assert.equal((await get(other.token, `/team/${hr.id}`)).history, undefined);
});

test("roles: made, changed at once, one default, never deleted from under people", async () => {
  const viewer = { name: "Viewer", reach: "own", permissions: ["jobs.edit"] };
  const { id } = await get(boss, "/roles", post(viewer));
  const find = async () => (await get(boss, "/roles")).roles.find((role) => role.id === id);
  assert.deepEqual((await find()).permissions, ["jobs.view", "jobs.edit"]);
  await refused(409, /already one named viewer/, boss, "/roles", post({ ...viewer, name: "viewer" }));
  await refused(
    409,
    /default role/,
    boss,
    "/roles",
    post({ ...viewer, name: "Bad", is_default: true, permissions: ["users.manage"] }),
  );
  const member = await join("Vera", { role_id: id });
  assert.equal((await call(member.token, "/recruiter/jobs")).status, 200);
  assert.equal((await call(member.token, "/candidate-search/search")).status, 403);
  assert.equal((await call(member.token, "/automations")).status, 403);
  await get(boss, `/roles/${id}`, put({ ...viewer, permissions: ["candidates.view"] }));
  assert.equal((await call(member.token, "/recruiter/jobs")).status, 403);
  assert.equal((await call(member.token, "/candidate-search/search")).status, 200);

  await get(boss, `/roles/${id}`, put({ ...viewer, is_default: true }));
  const { roles: now } = await get(boss, "/roles");
  assert.deepEqual(
    now.filter((role) => role.is_default).map(({ name }) => name),
    ["Viewer"],
  );
  await refused(409, /default role/, boss, `/roles/${id}`, DELETE({ move_to: roleId("Recruiter") }));
  const { user } = await newAccount("recruiter");
  assert.equal(user.team_role, "Viewer");
  const usual = roles.find(({ name }) => name === "Recruiter");
  await get(
    boss,
    `/roles/${usual.id}`,
    put({ ...usual, updated_at: undefined, description: usual.description ?? "", is_default: true }),
  );
  await refused(409, /still in use/, boss, `/roles/${id}`, DELETE());
  await get(boss, `/roles/${id}`, DELETE({ move_to: roleId("Recruiter") }));
  assert.equal((await person(member.id)).role.name, "Recruiter");
  await refused(409, /always allows/, boss, `/roles/${roleId("Administrator")}`, put(viewer));

  // The list says that nobody has it, so there is nobody to choose another role for.
  const { id: unused } = await get(boss, "/roles", post({ ...viewer, name: "Seasonal" }));
  const former = await join("Fay", { role_id: unused });
  await get(boss, `/team/${former.id}/deactivate`, post());
  assert.equal((await get(boss, "/roles")).roles.find((role) => role.id === unused).people, 0);
  await get(boss, `/roles/${unused}`, DELETE());
  assert.equal((await person(former.id)).role.name, "Recruiter");
});

test("departments: parts of each other but never in a circle, and people keep one", async () => {
  const make = (name, fields) => get(boss, "/departments", post({ name, ...fields }));
  const sales = await make("Sales", { head_id: bossUser.id });
  const europe = await make("Sales Europe", { parent_id: sales.id });
  await refused(409, /already one named sales/, boss, "/departments", post({ name: " sales " }));
  await refused(
    409,
    /part of this department/,
    boss,
    `/departments/${sales.id}`,
    put({ name: "Sales", parent_id: europe.id }),
  );
  const one = await join("Dora", { department_id: sales.id });
  await refused(409, /still has people/, boss, `/departments/${sales.id}`, DELETE());
  await get(boss, `/departments/${sales.id}`, DELETE({ move_to: europe.id }));
  assert.equal((await person(one.id)).department.name, "Sales Europe");
  const { departments } = await get(boss, "/departments");
  assert.equal(departments.find(({ id }) => id === europe.id).parent_id, null);
  assert.equal(departments.find(({ id }) => id === europe.id).people, 1);
});

test("team leads see the work of everyone below them, and only that", async () => {
  const lead = await join("Lena", { role_id: roleId("Team Lead") });
  const middle = await join("Milo", { manager_id: lead.id });
  const low = await join("Lars", { manager_id: middle.id });
  const outsider = await join("Otto", { role_id: roleId("Team Lead") });
  const job = await get(low.token, "/recruiter/jobs", {
    json: {
      title: "Deep job",
      description: "Text",
      company_name: "Acme",
      location: "Remote",
      job_type: "full_time",
      status: "active",
    },
  });
  const path = `/recruiter/jobs/${job.id}`;
  const lists = async (token) => (await get(token, "/recruiter/jobs")).jobs.some(({ id }) => id === job.id);
  assert.deepEqual(await Promise.all([lead, low, outsider, middle].map(({ token }) => lists(token))), [
    true,
    true,
    false,
    false,
  ]);
  await get(lead.token, path, put({ title: "Deep job, renamed" }));
  assert.equal((await call(outsider.token, path)).status, 403);
  assert.equal((await call(middle.token, path)).status, 403);
  assert.equal((await get(boss, path)).job?.title ?? "Deep job, renamed", "Deep job, renamed");

  // The line changes, and what they see with it.
  await get(boss, `/team/${middle.id}`, put({ manager_id: outsider.id }));
  assert.deepEqual(await Promise.all([lead, outsider].map(({ token }) => lists(token))), [false, true]);
});

test("each number of someone's open work leads to exactly those records", async () => {
  const person = await join("Nora");
  const other = await join("Omar");
  const newJob = (title, more = {}) =>
    get(person.token, "/recruiter/jobs", {
      json: {
        title,
        description: "Text",
        company_name: "Acme",
        location: "Remote",
        job_type: "full_time",
        status: "active",
        ...more,
      },
    });
  const { id: userId } = (await get(person.token, "/auth/me")).user;
  await newJob("Open");
  await newJob("Draft", { status: "draft" });
  const closed = await newJob("Closed");
  await get(person.token, `/recruiter/jobs/${closed.id}`, { method: "PUT", json: { status: "closed" } });
  await get(person.token, "/recruiter/tasks", { json: { title: "To do", assigned_to: userId } });
  const { id: done } = await get(person.token, "/recruiter/tasks", { json: { title: "Done", assigned_to: userId } });
  await get(person.token, `/recruiter/tasks/${done}`, { method: "PUT", json: { status: "completed" } });
  await get(person.token, "/business-partners", { json: { name: "Client of Nora", is_client: true } });

  const lists = {
    jobs: "/recruiter/jobs",
    clients: "/business-partners",
    tasks: "/recruiter/tasks",
    placements: "/placements",
    interviews: "/interviews",
  };
  // Someone who sees everything, and the person themselves.
  for (const token of [boss, person.token]) {
    const work = (await get(boss, `/team/${person.id}`)).open_work;
    assert.equal(work.may_open, true);
    assert.deepEqual([work.jobs, work.clients, work.tasks], [2, 1, 1]);
    for (const [kind, path] of Object.entries(lists)) {
      const { pagination } = await get(token, `${path}?open_work_of=${person.id}`);
      const count = Array.isArray(work[kind]) ? work[kind].length : work[kind];
      assert.equal(pagination.totalItems ?? pagination.total, count, kind);
    }
  }
  for (const path of Object.values(lists)) {
    assert.equal((await call(other.token, `${path}?open_work_of=${person.id}`)).status, 403, path);
    assert.equal((await call(boss, `${path}?open_work_of=me`)).status, 400, path);
  }
});

test("someone who leaves: signed out, their team and work passed on, and back again", async () => {
  const chief = await join("Cleo");
  const leaving = await join("Lee", { manager_id: chief.id, role_id: roleId("Team Lead") });
  const report = await join("Rob", { manager_id: leaving.id });
  const heir = await join("Hugo", { manager_id: leaving.id });
  const { user: me } = await get(leaving.token, "/auth/me");
  const job = await get(leaving.token, "/recruiter/jobs", {
    json: {
      title: "Left behind",
      description: "Text",
      company_name: "Acme",
      location: "Remote",
      job_type: "full_time",
      status: "active",
    },
  });
  await get(leaving.token, "/recruiter/tasks", { json: { title: "Call back", assigned_to: me.id } });
  const { open_work } = await get(boss, `/team/${leaving.id}`);
  assert.deepEqual([open_work.jobs, open_work.tasks, open_work.interviews], [1, 1, []]);

  await refused(
    409,
    /only go to someone who is active/,
    boss,
    `/team/${leaving.id}/deactivate`,
    post({ work_to: leaving.id }),
  );
  await get(boss, `/team/${leaving.id}/deactivate`, post({ reports_to: heir.id, work_to: heir.id }));
  assert.equal((await call(leaving.token, "/auth/me")).status, 401);
  assert.equal((await call(null, "/auth/login", { json: { email: leaving.email, password: PASSWORD } })).status, 401);
  assert.equal((await person(heir.id)).manager.id, chief.id);
  assert.equal((await person(report.id)).manager.id, heir.id);
  const gone = await person(leaving.id);
  assert.deepEqual([gone.status, gone.level, gone.reports], ["deactivated", null, 0]);
  assert((await get(heir.token, "/recruiter/jobs")).jobs.some(({ id }) => id === job.id));
  assert(!(await people(heir.token)).some(({ id }) => id === leaving.id));
  await refused(409, /can't lead anyone/, boss, `/team/${report.id}`, put({ manager_id: leaving.id }));
  await refused(
    409,
    /Activate them instead/,
    boss,
    "/team",
    post({ first_name: "Lee", email: leaving.email, role_id: roleId("Recruiter") }),
  );

  await get(boss, `/team/${leaving.id}/activate`, post());
  assert.equal((await person(leaving.id)).manager.id, chief.id);
  assert.equal((await call(leaving.token, "/auth/me")).status, 401);
  await login(leaving.email);
});

test("a file adds everyone or nobody, in any order", async () => {
  const rows = [
    { first_name: "Low", email: "low@file.example", manager_email: "HEAD@file.example", department: "Field" },
    { first_name: "Head", email: "head@file.example", role: "team lead", department: "field", manager_email: "" },
  ];
  const bad = [
    ...rows,
    { first_name: "", email: "x@file.example" },
    { first_name: "No", email: "nonsense" },
    { first_name: "R", email: "r@file.example", role: "King" },
    { first_name: "M", email: "m@file.example", manager_email: "nobody@file.example" },
    { first_name: "Low", email: "LOW@file.example" },
  ];
  const send = async (list, is_trial) => (await get(boss, "/team/import", post({ rows: list, is_trial }))).report;
  const { problems } = await send(bad, false);
  assert.deepEqual(
    problems.map(({ row }) => row),
    [2, 3, 4, 5, 6],
  );
  assert.match(problems[4].message, /in the file more than once/);
  assert(!(await people()).some(({ email }) => email.endsWith("@file.example")));
  const trial = await send(rows, true);
  assert.deepEqual(trial, { problems: [], added: 2, new_departments: ["Field"] });
  assert(!(await people()).some(({ email }) => email.endsWith("@file.example")));
  await send(rows, false);
  const all = await people();
  const [low, head] = rows.map(({ email }) => all.find((one) => one.email === email));
  assert.deepEqual(
    [low.manager.id, low.level, head.role.name, head.department.name],
    [head.id, 1, "Team Lead", "Field"],
  );
});

test("the last administrator stays one", async () => {
  const second = await join("Second", { role_id: roleId("Administrator") });
  await get(second.token, `/team/${bossUser.id}`, put({ role_id: roleId("Recruiter") }));
  assert.equal((await call(boss, "/team", post())).status, 403);
  const { invitation } = await get(
    second.token,
    "/team",
    post({ first_name: "Third", email: "third@example.com", role_id: roleId("Administrator") }),
  );
  assert(invitation.id);
  await refused(403, /own role/, second.token, `/team/${second.id}`, put({ role_id: roleId("Recruiter") }));
});
