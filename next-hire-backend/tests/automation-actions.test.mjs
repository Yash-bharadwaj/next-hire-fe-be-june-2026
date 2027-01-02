import assert from "node:assert/strict";
import { test } from "node:test";
import { startMailServer, startServer } from "./helpers.mjs";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const { mails, settings: mailSettings } = await startMailServer();

const { call, get, newAccount, runSql, runsOf, recruiter, candidate } = await startServer({
  AUTOMATION_RETRY_MS: "50,50",
  AUTOMATION_EMAILS_PER_DAY: "4",
  AUTOMATION_NIGHT: "off",
  ...mailSettings,
});
const colleague = await newAccount("recruiter");

const until = async (what, check) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`waited too long: ${what}`);
};
/** Long enough for anything that shouldn't happen to have happened. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 800));

const put = (json) => ({ method: "PUT", json });
const post = { method: "POST" };

const automate = async (event_type, actions, more = {}, token = recruiter) => {
  const { automation } = await get(token, "/automations", {
    json: { name: `On ${event_type}`, event_type, is_active: true, actions, ...more },
  });
  const runs = () => runsOf(token, automation.id);
  return {
    ...automation,
    runs,
    run: (status) =>
      until(`${event_type} ${status}`, async () => {
        const run = (await runs()).find((one) => one.status === status && !one.is_test);
        return run && (await get(token, `/automation-runs/${run.id}`)).run;
      }),
    off: () => get(token, `/automations/${automation.id}`, put({ is_active: false })),
  };
};

const newJob = (more = {}) =>
  get(recruiter, "/recruiter/jobs", {
    json: {
      title: "Data analyst",
      description: "Text",
      company_name: "Acme",
      location: "Pune",
      job_type: "full_time",
      status: "active",
      ...more,
    },
  });
/** Gives back the submission's id. */
const apply = async (job) => (await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} })).submission_id;
const tasksNamed = async (title, token = recruiter) => {
  const { tasks } = await get(token, "/recruiter/tasks?limit=100");
  return tasks.filter((task) => task.title === title);
};
const notice = (title, to = "me") => ({ kind: "notice", to, title });
const daysAgo = (days) => (process.env.TEST_POSTGRES_URL ? new Date(Date.now() - days * DAY) : sqliteTime(-days * DAY));
const sqliteTime = (distance) =>
  new Date(Date.now() + distance).toISOString().replace("T", " ").replace("Z", " +00:00");

test("a task is made once, with the record's details and a due date", async () => {
  const automation = await automate("submission.created", [
    {
      kind: "task",
      to: "recruiter",
      title: "Call {{candidate.first_name}} about {{job.title}} ({{job.job_type}})",
      text: "Deadline: {{job.application_deadline}}. Ask for {{job.recruiter}}.",
      priority: "high",
      due_in_days: 2,
    },
  ]);
  const job = await newJob({ title: "Task job", application_deadline: "2030-01-31" });
  await apply(job);
  const run = await automation.run("done");
  const { title } = run.steps[0].request;
  assert.match(title, /^Call \w+ about Task job \(Full time\)$/);
  const tasks = await tasksNamed(title);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].priority, "high");
  assert.match(tasks[0].description, /^Deadline: Thursday,? 31 January 2030\. Ask for \w+/);
  const today = new Date(new Date().toISOString().slice(0, 10)).getTime();
  assert.equal(new Date(tasks[0].due_date).getTime(), today + 2 * DAY);
  assert.equal(tasks[0].job_id, job.id);
  await automation.off();
});

test("a notice shows under the bell of the one it is for", async () => {
  const automation = await automate("job.created", [notice("New: {{job.title}}", colleague.user.id)]);
  const job = await newJob({ title: "Bell job" });
  await automation.run("done");
  const bell = async (token) => (await get(token, "/dashboard/activity?limit=50")).activities;
  const mine = (await bell(colleague.token)).find(({ action }) => action === "New: Bell job");
  assert.deepEqual([mine.module, mine.record_id], ["job", job.id]);
  assert(!(await bell(recruiter)).some(({ action }) => action === "New: Bell job"));
  await automation.off();
});

test("an email goes to the candidate, and answers go to the recruiter", async () => {
  const email = {
    kind: "email",
    to: "candidate",
    title: "Thank you, {{candidate.first_name}}",
    text: "We got your application for {{job.title}}.",
  };
  // The new account's sign-up code came here too.
  mails.length = 0;
  const automation = await automate("submission.created", [email]);
  await get(recruiter, `/automations/${automation.id}/test`, post);
  await apply(await newJob({ title: "Mail job" }));
  const run = await automation.run("done");
  const [trial, real] = mails.map((mail) => mail.replace(/=\r\n/g, ""));
  assert.match(trial, /^To: recruiter/im);
  assert.match(trial, /^Subject: Thank you/im);
  assert.match(real, /^To: candidate/im);
  assert.match(real, /^Reply-To: recruiter/im);
  assert.match(real, /We got your application for Mail job\./);
  assert.match(run.steps[0].request.title, /^Thank you, \w/);

  // The day's limit counts emails that went out, tests included.
  for (const count of [3, 4]) {
    await apply(await newJob());
    await until(
      `${count} emails`,
      async () => (await automation.runs()).filter((one) => one.status === "done").length === count,
    );
  }
  await apply(await newJob());
  const failed = await automation.run("failed");
  assert.equal(failed.steps[0].problem.code, "email_limit");
  assert.equal(mails.length, 4);
  await automation.off();
});

test("an email to a candidate needs a job, and a person has to be known", async () => {
  const refused = [
    ["candidate.created", { kind: "email", to: "candidate", title: "Hi", text: "Hi" }],
    ["candidate.created", notice("Hi", "recruiter")],
    ["job.created", notice("Hi", "00000000-0000-4000-8000-000000000000")],
    ["job.created", notice("Hi {{candidate.first_name}}")],
    ["job.created", notice(" ")],
    ["job.created", { kind: "task", to: "me", title: "Hi", due_in_days: -1 }],
    ["job.created", { ...notice("Hi"), wait: { amount: 0, unit: "days" } }],
    ["job.created", { kind: "fax", to: "me" }],
    ["job.created", undefined],
  ];
  for (const [event_type, action] of refused) {
    const json = { name: "A", event_type, actions: [action] };
    assert.equal((await call(recruiter, "/automations", { json })).status, 400, JSON.stringify(json));
  }
  for (const timing of [undefined, { amount: 0, unit: "days", direction: "before" }, { amount: 1, unit: "years" }]) {
    const json = { name: "A", event_type: "interview.time", timing, actions: [notice("Hi")] };
    assert.equal((await call(recruiter, "/automations", { json })).status, 400, JSON.stringify(timing));
  }
});

test("automations can follow from each other, but never go round", async () => {
  const task = (title) => ({ kind: "task", to: "me", title, priority: "low" });
  const first = await automate("job.closed", [task("Round one")]);
  const second = await automate("task.created", [task("Round two")]);
  const job = await newJob({ title: "Round job" });
  await get(recruiter, `/recruiter/jobs/${job.id}`, put({ status: "closed" }));
  await first.run("done");
  await second.run("done");
  await settle();
  assert.equal((await second.runs()).length, 1);
  assert.equal((await tasksNamed("Round two")).length, 1);
  await first.off();
  await second.off();
});

test("an action can wait", async () => {
  const automation = await automate("job.paused", [{ ...notice("Later"), wait: { amount: 2, unit: "hours" } }]);
  const job = await newJob();
  await get(recruiter, `/recruiter/jobs/${job.id}`, put({ status: "paused" }));
  const run = await automation.run("waiting");
  await settle();
  const [step] = (await get(recruiter, `/automation-runs/${run.id}`)).run.steps;
  assert.equal(step.status, "waiting");
  const wait = new Date(step.next_attempt_at) - Date.now();
  assert(wait > 1.9 * HOUR && wait <= 2 * HOUR);
  await automation.off();
});

test("a task is made at once, and the days to wait are the days until it is due", async () => {
  const automation = await automate("job.paused", [
    { kind: "task", to: "me", title: "Remind me", due_in_days: 0, wait: { amount: 1, unit: "days" } },
  ]);
  const job = await newJob();
  await get(recruiter, `/recruiter/jobs/${job.id}`, put({ status: "paused" }));
  await automation.run("done");
  const [task] = await tasksNamed("Remind me");
  const today = new Date(new Date().toISOString().slice(0, 10)).getTime();
  assert.equal(new Date(task.due_date).getTime(), today + DAY);
  await automation.off();
});

const schedule = async (title, distance) => {
  const job = await newJob({ title });
  const submission = { id: await apply(job) };
  const json = { interview_type: "video", scheduled_at: new Date(Date.now() + distance).toISOString() };
  await get(recruiter, `/recruiter/submissions/${submission.id}/interviews`, { json });
  return { submission, job };
};

test("what is over is cleaned up after 30 days, but not what still waits for its time", async () => {
  const waiting = await automate("job.paused", [{ ...notice("Much later"), wait: { amount: 60, unit: "days" } }]);
  const over = await automate("job.paused", [notice("At once")]);
  const job = await newJob();
  await get(recruiter, `/recruiter/jobs/${job.id}`, put({ status: "paused" }));
  const [open, done] = [await waiting.run("waiting"), await over.run("done")];
  const longAgo = daysAgo(45);
  await runSql("UPDATE automation_events SET created_at = ? WHERE id = ?", [longAgo, open.event.id]);
  await runSql("UPDATE automation_runs SET created_at = ? WHERE id = ?", [longAgo, open.id]);
  await runSql("UPDATE automation_runs SET created_at = ?, finished_at = ? WHERE id = ?", [longAgo, longAgo, done.id]);
  await until("the clean-up", async () => (await call(recruiter, `/automation-runs/${done.id}`)).status === 404);
  // Another round, in which it would go too.
  await settle();
  assert.equal((await get(recruiter, `/automation-runs/${open.id}`)).run.status, "waiting");
  assert.equal((await call(recruiter, `/automation-events/${open.event.id}`)).status, 200);
  await waiting.off();
  await over.off();
});

test("before an interview it runs once, and again when the interview moves", async () => {
  const soon = await schedule("Soon", 20 * HOUR);
  await schedule("Far", 5 * DAY);
  const before = { timing: { amount: 1, unit: "days", direction: "before" } };
  const automation = await automate("interview.time", [notice("Prepare {{job.title}} at {{interview.scheduled_at}}")], {
    ...before,
    time_zone: "Asia/Kolkata",
  });
  const theirs = await automate("interview.time", [notice("Not mine")], before, colleague.token);
  const run = await automation.run("done");
  assert.match(run.steps[0].request.title, /^Prepare Soon at \w+,? \d+ \w+ \d{4}.* \d\d:\d\d .*(GMT\+5:30|IST)$/);
  await settle();
  const labels = async () => (await automation.runs()).map(({ event }) => event.record_label);
  assert.equal((await labels()).filter((label) => label.endsWith("Soon")).length, 1);
  assert(!(await labels()).some((label) => label.endsWith("Far")));
  assert.deepEqual(await theirs.runs(), []);

  const json = { interview_type: "video", scheduled_at: new Date(Date.now() + 21 * HOUR).toISOString(), replace: true };
  await get(recruiter, `/recruiter/submissions/${soon.submission.id}/interviews`, { json });
  await until(
    "the moved interview",
    async () => (await labels()).filter((label) => label.endsWith("Soon")).length === 2,
  );
  await automation.off();
});

test("after a time of silence it runs once, but not for what was silent long before", async () => {
  const old = await schedule("Old", 9 * DAY);
  await runSql("UPDATE submissions SET status_changed_at = ? WHERE id = ?", [daysAgo(6), old.submission.id]);
  const automation = await automate("submission.waiting", [notice("{{job.title}} waits")], {
    timing: { amount: 3, unit: "days", direction: "after" },
  });
  await runSql("UPDATE automations SET active_since = ? WHERE id = ?", [daysAgo(1), automation.id]);
  const quiet = await schedule("Quiet", 9 * DAY);
  const closed = await schedule("Closed", 9 * DAY);
  await get(
    recruiter,
    `/recruiter/submissions/${closed.submission.id}/status`,
    put({ status: "rejected", cancel_interview: true }),
  );
  for (const { submission } of [quiet, closed]) {
    await runSql("UPDATE submissions SET status_changed_at = ? WHERE id = ?", [daysAgo(3.2), submission.id]);
  }
  await automation.run("done");
  await settle();
  const runs = await automation.runs();
  assert.deepEqual(
    runs.map(({ event }) => event.record_label.split(", ").at(-1)),
    ["Quiet"],
  );
  await automation.off();
});

test("a job that gets no submissions counts from the last one", async () => {
  const automation = await automate("job.quiet", [notice("{{job.title}} is quiet")], {
    timing: { amount: 7, unit: "days", direction: "after" },
  });
  await runSql("UPDATE automations SET active_since = ? WHERE id = ?", [daysAgo(1), automation.id]);
  const [quiet, busy] = [await newJob({ title: "Quiet job" }), await newJob({ title: "Busy job" })];
  await apply(busy);
  for (const { id } of [quiet, busy]) {
    await runSql("UPDATE jobs SET status_changed_at = ? WHERE id = ?", [daysAgo(7.2), id]);
  }
  await automation.run("done");
  await settle();
  assert.deepEqual(
    (await automation.runs()).map(({ event }) => event.record_id),
    [quiet.id],
  );
  await automation.off();
});

test("a status keeps its date until it changes", async () => {
  const job = await newJob();
  await runSql("UPDATE jobs SET status_changed_at = ? WHERE id = ?", [daysAgo(4), job.id]);
  const since = async () => Date.now() - new Date((await get(recruiter, `/jobs/${job.id}`)).job.status_changed_at);
  await get(recruiter, `/recruiter/jobs/${job.id}`, put({ title: "Other" }));
  assert((await since()) > 3 * DAY);
  await get(recruiter, `/recruiter/jobs/${job.id}`, put({ status: "paused" }));
  assert((await since()) < HOUR);
});

test("a deleted candidate leaves nothing but a number", async () => {
  const automation = await automate("candidate.deleted", [notice("Gone: {{candidate.first_name}}{{candidate.phone}}")]);
  const { candidate: person } = await get(recruiter, "/candidate-search", {
    json: {
      email: `gone${Date.now()}@example.com`,
      first_name: "Vanished",
      last_name: "Person",
      phone: "+91 98450 12345",
    },
  });
  await get(recruiter, `/candidate-search/${person.id}`, { method: "DELETE" });
  const run = await automation.run("done");
  assert.equal(run.steps[0].request.title, "Gone:");
  assert(!JSON.stringify(run).includes("Vanished"));
  await automation.off();
});
