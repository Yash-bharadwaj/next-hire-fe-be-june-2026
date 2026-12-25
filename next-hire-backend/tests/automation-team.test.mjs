import assert from "node:assert/strict";
import { test } from "node:test";
import { startMailServer, startServer } from "./helpers.mjs";

const { mails, settings } = await startMailServer();
const { origin, call, get, newAccount, runsOf, recruiter, candidate } = await startServer({
  AUTOMATION_NIGHT: "off",
  ...settings,
});
const colleague = await newAccount("recruiter");

const LOGO =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAoAHgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDDooopHkhRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAf/Z";

const until = async (what, check) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`waited too long: ${what}`);
};
const put = (json) => ({ method: "PUT", json });
const post = { method: "POST" };
const statusOf = async (...request) => (await call(...request)).status;

const automate = async (event_type, actions, more = {}, token = recruiter) => {
  const json = { name: `On ${event_type}`, event_type, is_active: true, actions, ...more };
  const { automation } = await get(token, "/automations", { json });
  return {
    ...automation,
    run: (status) =>
      until(`${event_type} ${status}`, async () => {
        const run = (await runsOf(token, automation.id)).find((one) => one.status === status && !one.is_test);
        return run && (await get(token, `/automation-runs/${run.id}`)).run;
      }),
    now: async () => (await get(token, `/automations/${automation.id}`)).automation,
    off: () => get(token, `/automations/${automation.id}`, put({ is_active: false })),
  };
};
const newJob = (title, token = recruiter) =>
  get(token, "/recruiter/jobs", {
    json: {
      title,
      description: "Text",
      company_name: "Acme",
      location: "Pune",
      job_type: "full_time",
      status: "active",
    },
  });
const apply = async (job) => (await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} })).submission_id;
const submissionStatus = async (id) => (await get(recruiter, `/submissions/${id}`)).submission.status;
const moveTo = (value, more = {}) => ({ kind: "change", field: "submission.status", value, ...more });
const versions = async (id, of = "automations", token = recruiter) =>
  (await get(token, `/${of}/${id}/versions`)).versions;

test("every ready-made automation can be saved as it is", async () => {
  const { ideas, events } = await get(recruiter, "/automations/catalogue");
  const { connection } = await get(recruiter, "/automation-connections", {
    json: { name: "Payroll", url: "https://example.com/hook" },
  });
  const { connection: chat } = await get(recruiter, "/automation-connections", {
    json: { name: "Team", integration: "slack", url: "https://hooks.slack.com/services/T0/B0/x" },
  });
  const { starters } = await get(recruiter, "/automation-templates");
  const screening = starters.find(({ kind, module }) => kind === "agent" && module === "submission");
  const { template: agent } = await get(recruiter, "/automation-templates", { json: screening });
  assert(ideas.length >= 10);
  for (const { key, problem, ...idea } of ideas) {
    assert(key && problem && events.some(({ type }) => type === idea.event_type), key);
    const actions = idea.actions.map((action) => ({
      ...action,
      ...(action.kind === "webhook" && { connection_id: connection.id }),
      ...(action.kind === "call" && { connection_id: chat.id, operation: "post" }),
      ...(action.kind === "agent" && { agent_id: agent.id }),
    }));
    const reply = await call(recruiter, "/automations", { json: { ...idea, actions } });
    assert.equal(reply.status, 201, `${key}: ${reply.text}`);
  }
});

test("a record is changed the way a person would", async () => {
  const review = await automate("submission.created", [moveTo("first_round")]);
  const id = await apply(await newJob("Change job"));
  const run = await review.run("done");
  assert.deepEqual(run.steps[0].request, {
    change: { field: "submission.status", from: "new_candidate", to: "first_round" },
  });
  assert.equal(await submissionStatus(id), "first_round");
  // The app shows who did it and when, as if the owner had.
  const { reviewed_at, status_history } = (await get(recruiter, `/submissions/${id}`)).submission;
  assert(reviewed_at);
  assert.deepEqual([status_history.at(-1).from, status_history.at(-1).to], ["new_candidate", "first_round"]);

  // A test leaves the record alone.
  const { run: trial } = await get(recruiter, `/automations/${review.id}/test`, post);
  assert.equal(trial.steps[0].status, "skipped");
  assert.equal(trial.steps[0].problem.code, "already_so");
  await review.off();

  // Whoever is rejected stays rejected.
  const late = await automate("submission.rejected", [moveTo("final_round")]);
  await get(recruiter, `/recruiter/submissions/${id}/status`, put({ status: "rejected" }));
  assert.equal((await late.run("skipped")).steps[0].problem.code, "not_possible");
  assert.equal(await submissionStatus(id), "rejected");
  await late.off();
});

test("a change can wait for a yes, and a test of it changes nothing", async () => {
  const reject = await automate("submission.created", [moveTo("rejected", { approve: true })]);
  const id = await apply(await newJob("Reject job"));
  const run = await reject.run("to_approve");
  assert.equal(await submissionStatus(id), "new_candidate");
  const { run: trial } = await get(recruiter, `/automations/${reject.id}/test`, post);
  assert.equal(trial.steps[0].status, "done");
  assert.equal(await submissionStatus(id), "new_candidate");
  await get(recruiter, `/automation-outputs/${run.steps[0].id}/decision`, { json: { approve: true } });
  await reject.run("done");
  assert.equal(await submissionStatus(id), "rejected");
  await reject.off();
});

test("only what may be changed can be changed", async () => {
  const refused = [
    ["submission.created", moveTo("hired")],
    ["submission.created", { kind: "change", field: "submission.submission_id", value: "1" }],
    ["submission.created", { kind: "change", field: "ticket.status", value: "closed" }],
    ["job.created", { kind: "change", field: "job.status", value: "gone" }],
  ];
  for (const [event_type, action] of refused) {
    assert.equal(
      await statusOf(recruiter, "/automations", { json: { name: "A", event_type, actions: [action] } }),
      400,
    );
  }
  // A colleague is not on this job, so their automation never gets as far as the job's records.
  const theirs = await automate("submission.created", [moveTo("first_round")], {}, colleague.token);
  const id = await apply(await newJob("Not theirs"));
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.equal(await submissionStatus(id), "new_candidate");
  assert.deepEqual(await runsOf(colleague.token, theirs.id), []);
  await theirs.off();
});

test("the results count what was done, without tests", async () => {
  const automation = await automate(
    "job.created",
    [
      { kind: "task", to: "me", title: "Start", priority: "low" },
      { kind: "notice", to: "me", title: "Started" },
    ],
    { conditions: [{ field: "job.title", operator: "contains", value: "Count" }] },
  );
  await get(recruiter, `/automations/${automation.id}/test`, post);
  await newJob("Count one");
  await newJob("Count two");
  await newJob("Other");
  const results = await until("the results", async () => {
    const { results } = await automation.now();
    return results.done === 2 && results.not_met === 1 && results;
  });
  assert.deepEqual(results, { ran: 2, done: 2, failed: 0, not_met: 1, actions: 4, saved_minutes: 6 });
  await automation.off();
});

test("every change is remembered, and an old version can be brought back", async () => {
  const automation = await automate("job.created", [{ kind: "notice", to: "me", title: "One" }]);
  const path = `/automations/${automation.id}`;
  const saved = { ...automation, actions: [{ kind: "notice", to: "me", title: "Two" }], name: "Renamed" };
  await get(recruiter, path, put(saved));
  await get(recruiter, path, put(saved));
  await get(recruiter, path, put({ is_active: false }));
  const history = await versions(automation.id);
  assert.deepEqual(history.map(({ what, number, parts }) => [what, number, parts.sort()]).sort(), [
    ["changed", 2, ["actions", "name"]],
    ["created", 1, []],
    ["turned_off", 2, []],
  ]);
  assert(history.every(({ changed_by }) => changed_by));
  const first = history.find(({ number }) => number === 1).content;
  assert.equal(first.actions[0].title, "One");
  const { automation: back } = await get(recruiter, path, put(first));
  assert.deepEqual([back.actions[0].title, back.version, back.is_active], ["One", 3, false]);
  assert.equal(await statusOf(colleague.token, `${path}/versions`), 403);
});

test("a colleague takes a shared automation with all it needs, for their own records", async () => {
  const { template } = await get(recruiter, "/automation-templates", {
    json: {
      kind: "document",
      name: "Sheet",
      module: "job",
      title: "{{job.title}}",
      content: { blocks: [{ type: "text", text: "Hi" }] },
    },
  });
  const { connection } = await get(recruiter, "/automation-connections", {
    json: { name: "Mine", url: "https://example.com/mine" },
  });
  const { eventType } = await get(recruiter, "/automation-event-types", {
    json: { name: "Becomes urgent", module: "job", field: "priority", to_value: "high" },
  });
  const original = await automate(
    `custom:${eventType.id}`,
    [
      { kind: "document", template_id: template.id },
      { kind: "webhook", connection_id: connection.id, include: [] },
    ],
    { name: "Urgent jobs" },
  );
  const copy = `/automations/${original.id}/copy`;
  const listed = async () =>
    (await get(colleague.token, "/automations/shared")).shared.find(({ id }) => id === original.id);
  assert.equal(await statusOf(colleague.token, copy, post), 403);
  assert.equal(await listed(), undefined);

  await get(recruiter, `/automations/${original.id}`, put({ is_shared: true }));
  const shared = await listed();
  assert.equal(shared.event.label, "Becomes urgent");
  assert.deepEqual([shared.taken, shared.actions[1].connection_id], [false, ""]);
  assert(shared.shared_by);
  assert(!JSON.stringify(shared).includes(connection.id));

  const { automation: taken } = await get(colleague.token, copy, post);
  assert.deepEqual([taken.name, taken.is_active, taken.is_shared], ["Urgent jobs", false, false]);
  assert.notEqual(taken.event_type, original.event_type);
  assert.notEqual(taken.actions[0].template_id, template.id);
  assert.equal(
    (await get(colleague.token, `/automation-templates/${taken.actions[0].template_id}`)).template.name,
    "Sheet",
  );
  // Without a connection of their own it can't be turned on, but it can be tried.
  const mine = `/automations/${taken.id}`;
  const refused = await call(colleague.token, mine, put({ is_active: true }));
  assert.equal(refused.status, 400);
  assert.match(refused.text, /connection/);
  await newJob("Their job", colleague.token);
  const { run } = await get(colleague.token, `${mine}/test`, post);
  assert.deepEqual(
    run.steps.map(({ problem }) => problem?.code),
    [undefined, "no_connection"],
  );
  const actions = [taken.actions[0]];
  await get(colleague.token, mine, put({ actions, is_active: true }));

  // Taking it again uses the same template, and tells when there is a newer version.
  assert.deepEqual([(await listed()).taken, (await listed()).is_newer], [true, false]);
  await get(recruiter, `/automations/${original.id}`, put({ name: "Urgent jobs 2" }));
  assert.equal((await listed()).is_newer, true);
  const { automation: again } = await get(colleague.token, copy, post);
  assert.equal(again.actions[0].template_id, taken.actions[0].template_id);

  // Theirs goes on when it is no longer shared, and even when it is gone.
  await get(recruiter, `/automations/${original.id}`, { method: "DELETE" });
  const job = await newJob("Urgent one", colleague.token);
  await get(colleague.token, `/recruiter/jobs/${job.id}`, put({ priority: "high" }));
  await until("the copy", async () =>
    (await runsOf(colleague.token, taken.id)).some(({ status }) => status === "done"),
  );

  // A second one of your own keeps everything.
  const { automation: second } = await get(colleague.token, `${mine}/copy`, post);
  assert.deepEqual([second.name, second.actions, second.is_active], ["Urgent jobs (copy)", actions, false]);
});

test("a template that is off can't be chosen, and one in use can't be turned off", async () => {
  const json = {
    kind: "document",
    name: "Off",
    module: "job",
    title: "T",
    content: { blocks: [{ type: "text", text: "A" }] },
  };
  const { template } = await get(recruiter, "/automation-templates", { json });
  const path = `/automation-templates/${template.id}`;
  const automation = await automate("job.created", [{ kind: "document", template_id: template.id }]);
  assert.equal(await statusOf(recruiter, path, put({ is_active: false })), 409);
  await automation.off();
  await get(recruiter, path, put({ is_active: false }));
  const refused = await call(recruiter, `/automations/${automation.id}`, put({ is_active: true }));
  assert.match(refused.text, /turned off/);
  // Turning the automation off still works.
  await automation.off();
  await get(recruiter, path, put({ ...json, title: "Other title" }));
  const history = await versions(template.id, "automation-templates");
  assert.deepEqual(history.map(({ what, parts }) => [what, ...parts]).sort(), [
    ["changed", "title"],
    ["created"],
    ["turned_off"],
  ]);
});

test("a logo is on the page, in the PDF and in the email", async () => {
  const upload = (data) => ({ json: { data } });
  const { logo } = await get(recruiter, "/automation-templates/logos", upload(LOGO));
  assert.equal((await get(recruiter, "/automation-templates/logos", upload(LOGO))).logo.id, logo.id);
  assert.deepEqual((await get(recruiter, "/automation-templates/logos")).logos, [logo]);
  assert.deepEqual((await get(colleague.token, "/automation-templates/logos")).logos, []);
  for (const bad of ["", "data:image/png;base64,AAAA", "data:image/jpeg;base64,AAAA", LOGO.slice(0, 60)]) {
    assert.equal(await statusOf(recruiter, "/automation-templates/logos", upload(bad)), 400, bad);
  }
  await newJob("Logo job");
  const page = (kind, id = logo.id) => ({
    json: { kind, module: "job", title: "Logo", content: { logo: id, blocks: [{ type: "text", text: "Hi" }] } },
  });
  for (const kind of ["document", "email"]) {
    const { html } = await get(recruiter, "/automation-templates/preview", page(kind));
    assert(html.includes(logo.url), kind);
  }
  assert.equal(await statusOf(recruiter, "/automation-templates/preview", page("document", colleague.user.id)), 400);
  const pdf = await fetch(`${origin}/api/v1/automation-templates/preview?format=pdf`, {
    method: "POST",
    headers: { authorization: `Bearer ${recruiter}`, "content-type": "application/json" },
    body: JSON.stringify(page("document").json),
  });
  assert.match(Buffer.from(await pdf.arrayBuffer()).toString("latin1"), /\/Subtype \/Image/);

  const { template } = await get(recruiter, "/automation-templates", {
    json: { ...page("email").json, name: "With logo" },
  });
  const automation = await automate("job.created", [{ kind: "email", to: "me", template_id: template.id }]);
  mails.length = 0;
  await newJob("Logo mail");
  await automation.run("done");
  const [mail] = mails.map((one) => one.replace(/=\r\n/g, "").replace(/=3D/g, "="));
  assert.match(mail, /src="cid:picture-1"/);
  assert.match(mail, /Content-Id: <picture-1>/i);
  assert.match(mail, /Content-Type: image\/jpeg/i);
  await automation.off();
});
