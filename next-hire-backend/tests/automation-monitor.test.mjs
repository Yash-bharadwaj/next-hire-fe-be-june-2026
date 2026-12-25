import assert from "node:assert/strict";
import { test } from "node:test";
import { startMailServer, startServer } from "./helpers.mjs";

const { mails, settings } = await startMailServer();
const { call, get, newAccount, runsOf, recruiter, candidate } = await startServer({
  ...settings,
  AUTOMATION_NIGHT: "off",
});
const stranger = (await newAccount("recruiter")).token;

const until = async (what, check) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`waited too long: ${what}`);
};
const post = { method: "POST" };
const automate = async (event_type, actions, more = {}) => {
  const { automation } = await get(recruiter, "/automations", {
    json: { name: `On ${event_type}`, event_type, is_active: true, actions, ...more },
  });
  return {
    ...automation,
    run: (status) =>
      until(`${event_type} ${status}`, async () => {
        const run = (await runsOf(recruiter, automation.id)).find((one) => one.status === status);
        return run && (await get(recruiter, `/automation-runs/${run.id}`)).run;
      }),
    off: () => get(recruiter, `/automations/${automation.id}`, { method: "PUT", json: { is_active: false } }),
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
const apply = async (job) => (await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} })).submission_id;
const notice = (title) => ({ kind: "notice", to: "me", title });
const output = async (id) => (await get(recruiter, `/automation-outputs/${id}`)).output;
const outputs = (query) => get(recruiter, `/automation-outputs?${query}`);
const eventOf = async (run, token = recruiter) =>
  (await get(token, `/automation-events/${run.event.id}`)).automationEvent;

test("every event has a number, a cause, a time and its outputs", async () => {
  const automation = await automate("submission.created", [notice("One"), notice("Two")]);
  const job = await newJob({ title: "Numbered job" });
  await apply(job);
  const run = await automation.run("done");
  const event = await eventOf(run);
  assert.equal(event.outputs, 2);
  assert.equal(event.status, "done");
  assert.equal(event.source, "app");
  assert.equal(event.event_label, "Submission is received");
  assert.match(event.record_label, /, Numbered job$/);
  // The candidate did it, and the recruiter is told who that is.
  assert(event.cause && event.cause !== "Time");
  assert(event.ms >= 0);
  const [one, two] = run.steps.map(({ number }) => number);
  assert.equal(two, one + 1);
  assert.equal(run.steps[0].receiver, event.runs[0].steps[1].receiver);

  const { run: trial } = await get(recruiter, `/automations/${automation.id}/test`, post);
  const tried = await eventOf(trial);
  assert.equal(tried.source, "test");
  assert(tried.number > event.number);
  assert.equal((await call(stranger, `/automation-events/${event.id}`)).status, 403);
  const { automationEvents } = await get(stranger, "/automation-events");
  assert.deepEqual(automationEvents, []);
  await automation.off();

  // What nobody waited for is there too, for whoever did it.
  await newJob({ title: "Unnoticed job" });
  const unused = await until("an event without an automation", async () => {
    const found = await get(recruiter, "/automation-events?search=unnoticed");
    return found.automationEvents[0];
  });
  assert.deepEqual([unused.status, unused.outputs, unused.ms], ["unused", 0, null]);
});

test("numbers are given once, also when much happens at the same time", async () => {
  const automation = await automate("job.created", [notice("One"), notice("Two")]);
  await Promise.all(Array.from({ length: 12 }, (_, index) => newJob({ title: `Busy ${index}` })));
  const runs = await until("12 runs", async () => {
    const all = await runsOf(recruiter, automation.id);
    return all.length === 12 && all.every(({ status }) => status === "done") && all;
  });
  assert.equal(new Set(runs.map(({ event }) => event.number)).size, 12);
  const { outputs: made } = await outputs(`automation_id=${automation.id}&limit=100`);
  assert.equal(new Set(made.map(({ number }) => number)).size, 24);
  await automation.off();
});

test("the queue shows what waits, does it now or leaves it out", async () => {
  const wait = { amount: 2, unit: "days" };
  const automation = await automate("job.paused", [
    { ...notice("Second"), wait },
    { ...notice("First"), wait: { amount: 1, unit: "days" } },
  ]);
  const job = await newJob({ title: "Queued job" });
  await get(recruiter, `/recruiter/jobs/${job.id}`, { method: "PUT", json: { status: "paused" } });
  await automation.run("waiting");
  const queue = async () => (await outputs(`queue=1&automation_id=${automation.id}`)).outputs;
  const [first, second] = await queue();
  assert.deepEqual([first.action.title, second.action.title], ["First", "Second"], "the next one first");
  assert(first.receiver && first.run.record_label === "Queued job");

  for (const what of ["run-now", "cancel", "retry"])
    assert.equal((await call(stranger, `/automation-outputs/${first.id}/${what}`, post)).status, 403);
  await get(recruiter, `/automation-outputs/${first.id}/run-now`, post);
  await until("it is done", async () => (await output(first.id)).status === "done");
  const { output: left } = await get(recruiter, `/automation-outputs/${second.id}/cancel`, post);
  assert.deepEqual([left.status, left.problem.code], ["skipped", "cancelled"]);
  assert.deepEqual(await queue(), []);
  assert.equal((await call(recruiter, `/automation-outputs/${second.id}/cancel`, post)).status, 409);
  assert.equal((await call(recruiter, `/automation-outputs/${second.id}/run-now`, post)).status, 409);
  assert.equal((await automation.run("done")).steps.length, 2);
  await automation.off();
});

test("cancelling an action leaves out those that need its answer", async () => {
  const { connection } = await get(recruiter, "/automation-connections", {
    json: { name: "Payroll", url: "https://example.invalid/hook" },
  });
  const keep = [{ key: "detail_1", label: "Number", path: "id" }];
  const webhook = { kind: "webhook", connection_id: connection.id, awaits_answer: true, keep };
  const automation = await automate("job.closed", [
    { ...webhook, wait: { amount: 1, unit: "days" } },
    notice("Number {{answer.detail_1}}"),
  ]);
  const job = await newJob();
  await get(recruiter, `/recruiter/jobs/${job.id}`, { method: "PUT", json: { status: "closed" } });
  const { steps } = await automation.run("waiting");
  assert.equal((await call(recruiter, `/automation-outputs/${steps[1].id}/run-now`, post)).status, 409);
  await get(recruiter, `/automation-outputs/${steps[0].id}/cancel`, post);
  const over = await automation.run("skipped");
  assert.deepEqual(
    over.steps.map(({ problem }) => problem.code),
    ["cancelled", "not_reached"],
  );
  await automation.off();
});

test("outputs are found, counted and tried again one by one", async () => {
  const automation = await automate("job.created", [
    { kind: "notice", to: "me", title: "Fine" },
    { kind: "webhook", connection_id: (await get(recruiter, "/automation-connections")).connections[0].id },
  ]);
  const job = await newJob({ title: "Broken receiver" });
  const failed = await until("a failure", async () => {
    const { outputs: found } = await outputs("status=failed&search=broken%20receiver");
    return found[0];
  });
  assert.equal(failed.format, "JSON");
  assert.equal(failed.receiver, "Payroll");
  assert.equal(failed.problem.code, "unknown_address");
  assert.equal(failed.request, undefined, "what was sent is only on the output's own page");
  const whole = await output(failed.id);
  assert.match(whole.request.body, /Broken receiver/);
  assert.equal(whole.run.context.job.id, job.id);
  const byNumber = await outputs(`search=%23${failed.number}`);
  assert(byNumber.outputs.some(({ id }) => id === failed.id));

  const { stats } = await get(recruiter, "/automation-outputs/stats");
  const { pagination } = await outputs("status=failed");
  assert.equal(stats.failed, pagination.totalItems);
  const facet = async (field) => (await outputs(`facet=${field}`)).options;
  assert(!JSON.stringify(await facet("status")).includes("not_met"));
  assert((await facet("kind")).some(({ value, label }) => value === "webhook" && label === "JSON"));
  assert((await facet("automation")).some(({ value }) => value === automation.name));
  assert((await facet("receiver")).some(({ value }) => value === "Payroll"));

  await get(recruiter, `/automation-outputs/${failed.id}/retry`, post);
  const again = await until("a second attempt", async () => {
    const now = await output(failed.id);
    return now.status === "failed" && now.attempts.length === 2 && now;
  });
  assert.equal(again.retries, 1);
  const { steps } = await automation.run("failed");
  assert.equal((await call(recruiter, `/automation-outputs/${steps[0].id}/retry`, post)).status, 409);
  assert.deepEqual((await get(stranger, "/automation-outputs")).outputs, []);
  await automation.off();
});

test("the bell forgets a question once it is answered", async () => {
  const automation = await automate("task.created", [{ ...notice("Ask first"), approve: true }]);
  await get(recruiter, "/recruiter/tasks", { json: { title: "Bell task", priority: "low" } });
  const run = await automation.run("to_approve");
  const asks = async () =>
    (await get(recruiter, "/dashboard/activity?limit=50")).activities.filter(({ action }) =>
      action?.startsWith("Waits for your yes"),
    ).length;
  assert.equal(await asks(), 1);
  await get(recruiter, `/automation-outputs/${run.steps[0].id}/decision`, { json: { approve: false } });
  assert.equal(await asks(), 0);
  await automation.off();
});

test("the simulator shows what would happen, and does nothing", async () => {
  const { template: letter } = await get(recruiter, "/automation-templates", {
    json: {
      name: "Letter",
      kind: "document",
      module: "submission",
      title: "Offer for {{job.title}}",
      content: { blocks: [{ type: "text", text: "Dear {{candidate.first_name}}" }] },
    },
  });
  const [connection] = (await get(recruiter, "/automation-connections")).connections;
  const urgent = [{ field: "job.priority", operator: "is", value: "high" }];
  const automation = await automate(
    "submission.hired",
    [
      { kind: "document", template_id: letter.id },
      { kind: "email", to: "candidate", title: "Hired as {{job.title}}", text: "Starts {{job.start_date}}" },
      { kind: "webhook", connection_id: connection.id },
      { ...notice("Later"), wait: { amount: 1, unit: "days" }, approve: true },
    ],
    { conditions: urgent },
  );
  const wider = await automate("submission.status_changed", [notice("Moved to {{submission.status}}")], {
    is_active: false,
  });
  const job = await newJob({ title: "Simulated job", priority: "low" });
  const submission = await apply(job);

  const { records } = await get(recruiter, "/automation-simulator/records?module=submission&search=simulated");
  assert.equal(records.length, 1);
  assert.equal(records[0].id, submission);
  assert.match(records[0].label, /, Simulated job$/);
  assert.deepEqual((await get(stranger, "/automation-simulator/records?module=submission")).records, []);

  const everything = async () => {
    const counts = await Promise.all(["/automation-events", "/automation-outputs"].map((path) => get(recruiter, path)));
    return [...counts.map(({ pagination }) => pagination.totalItems), mails.length];
  };
  await until("nothing is new", async () => {
    const { automationEvents } = await get(recruiter, "/automation-events?search=simulated");
    return automationEvents.length === 1 && automationEvents.every(({ number }) => number);
  });
  const before = await everything();
  const simulate = async (values) => {
    const json = { event_type: "submission.hired", record_id: submission, values };
    return get(recruiter, "/automation-simulator", { json });
  };

  const { simulated: unmet } = await simulate({});
  const [stopped, moved] = [automation, wider].map(({ id }) => unmet.find((run) => run.automation_id === id));
  assert.deepEqual([stopped.status, stopped.steps, stopped.checks[0].actual], ["not_met", [], "low"]);
  assert.equal(moved.automation.is_active, false);
  assert.equal(moved.steps[0].request.title, "Moved to Hired");

  const { simulated, context } = await simulate({ "job.priority": "high", "submission.status": "rejected" });
  assert.equal(context.submission.status, "hired", "someone who is hired stays hired");
  const run = simulated.find((one) => one.automation_id === automation.id);
  const [page, email, webhook, later] = run.steps;
  assert.deepEqual(
    run.steps.map(({ status }) => status),
    ["planned", "planned", "planned", "planned"],
  );
  assert.match(page.pages.document, /Dear /);
  assert.equal(page.template, "Letter");
  assert.equal(email.waits_for, "details_missing");
  assert.equal(email.request.places.find(({ name }) => name === "Job: Start date").value, null);
  assert.equal(JSON.parse(webhook.request.body).data.submission.status, "hired");
  assert.equal(later.waits_for, "to_approve");
  assert.deepEqual(await everything(), before);

  const refused = [
    { event_type: "submission.hired", record_id: submission, values: { "job.bill_rate_max": 1 } },
    { event_type: "submission.hired", record_id: submission, values: { "job.priority": "purple" } },
    { event_type: "submission.hired", record_id: "1" },
    { event_type: "nothing" },
  ];
  for (const json of refused) assert.equal((await call(recruiter, "/automation-simulator", { json })).status, 400);
  const theirs = { event_type: "submission.hired", record_id: submission };
  assert.equal((await call(stranger, "/automation-simulator", { json: theirs })).status, 403);

  // The same record and values can be sent for real, but only to the person who tries.
  const { run: trial } = await get(recruiter, `/automations/${automation.id}/test`, {
    json: { record_id: submission, values: { "job.priority": "high" } },
  });
  assert.equal(trial.record_label, records[0].label);
  assert(trial.checks[0].met);
  await automation.off();
});
