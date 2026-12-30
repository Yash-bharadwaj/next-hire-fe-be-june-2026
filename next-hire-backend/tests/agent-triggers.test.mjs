import assert from "node:assert/strict";
import { test } from "node:test";
import { startAiStandIn } from "./aiStandIn.mjs";
import { startMailServer, startServer } from "./helpers.mjs";

/*
 * Agents that start by themselves: when something happens to a record of their
 * kind, or when it is time. What they say stands on the page of the record, as
 * if somebody had pressed Run there.
 */

const ai = await startAiStandIn();
const { settings } = await startMailServer();
const { call, get, newAccount, runsOf, runSql, restart, recruiter, candidate } = await startServer({
  ...settings,
  ...ai.settings,
  GEMINI_API_KEY: "AIza-only-for-the-tests-1",
  AUTOMATION_RETRY_MS: "50,50",
});
const put = (json) => ({ method: "PUT", json });

const isAgent = ({ rules }) => rules.startsWith("You work for a recruiter");
/** What agents were told and gave to read, without what else the app asks an AI. */
const asked = [];
let answer = () => ({ fit: "Strong", why: "Knows SQL." });
let resume = {};
ai.says = (question) => {
  if (!isAgent(question)) return resume;
  asked.push(question.text);
  return answer(question.text);
};

const until = async (what, check) => {
  for (let attempt = 0; attempt < 200; attempt++) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`waited too long: ${what}`);
};
/** Long enough for the engine to have done what it is not supposed to do. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 700));

const agentInput = (name, { trigger, module = "submission", ...content } = {}) => ({
  kind: "agent",
  module,
  name,
  ...(trigger !== undefined && { trigger }),
  content: {
    instructions: "Compare them.",
    answers: [
      { key: "fit", label: "Fit", type: "choice", options: ["Strong", "Weak"] },
      { key: "why", label: "Why", type: "text" },
    ],
    ...content,
  },
});
const save = async (input, token = recruiter) => (await get(token, "/automation-templates", { json: input })).template;
const change = (agent, json) => get(recruiter, `/automation-templates/${agent.id}`, put(json));
const read = async (agent) => (await get(recruiter, `/automation-templates/${agent.id}`)).template;
/** The automation that starts the agent. */
const ownOf = async (agent) =>
  (await get(recruiter, "/automations")).automations.find(({ agent_id }) => agent_id === agent.id);
const refusal = async (path, options) => {
  const { status, body } = await call(recruiter, path, options);
  return `${status} ${body.message}`;
};
const newJob = (title) =>
  get(recruiter, "/recruiter/jobs", {
    json: {
      title,
      description: "Secret sauce: SQL",
      company_name: "Acme",
      location: "Pune",
      job_type: "full_time",
      status: "active",
    },
  });
const apply = async (title) => {
  const job = await newJob(title);
  await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} });
  const [{ id }] = await runSql("SELECT id FROM submissions WHERE job_id = ?", [job.id]);
  return id;
};
const onPage = async (module, id, agent, token = recruiter) =>
  (await get(token, `/agent-reports/${module}/${id}`)).reports.find((one) => one.agent.id === agent.id);
const answered = (module, id, agent) =>
  until(`${agent.name} to answer`, async () => {
    const report = await onPage(module, id, agent);
    return report.answered_at && report;
  });
const notices = async (part) =>
  (await runSql("SELECT title FROM notifications WHERE title LIKE ?", [`%${part}%`])).map(({ title }) => title);
const ON_SUBMISSION = { event_type: "submission.created", tell_me: true };

test("an agent starts by itself, and its answer stands on the page of the record", async () => {
  const agent = await save(agentInput("Matcher", { trigger: ON_SUBMISSION }));
  assert.deepEqual((await read(agent)).trigger, { event_type: "submission.created", timing: null, tell_me: true });
  assert.deepEqual((await read(agent)).used_by, []);

  const id = await apply("Self Starter");
  const report = await answered("submission", id, agent);
  assert.deepEqual(
    report.answers.map(({ name, value }) => [name, value]),
    [
      ["Fit", "Strong"],
      ["Why", "Knows SQL."],
    ],
  );
  assert.deepEqual([report.problem, report.started], [null, null]);
  assert.equal(asked.filter((text) => text.includes("Self Starter")).length, 1);
  await until("the notice", async () => (await notices("Matcher has an answer")).length === 1);
  assert.match((await notices("Matcher has an answer"))[0], /^Matcher has an answer: .+, Self Starter$/);

  // It is one piece of work, wherever it is counted, and stands in the list of events.
  assert.equal((await read(agent)).results.done, 1);
  const own = await ownOf(agent);
  assert.deepEqual([own.name, own.is_active, own.results.done], ["Matcher", true, 1]);
  assert.equal((await runsOf(recruiter, own.id))[0].status, "done");
  await change(agent, { trigger: null });
});

test("without a start of its own, an agent waits for somebody to press Run", async () => {
  const agent = await save(agentInput("By Hand"));
  assert.equal((await read(agent)).trigger, null);
  const id = await apply("Quiet Job");
  await settle();
  assert.equal((await onPage("submission", id, agent)).answered_at, null);
  const { report } = await get(recruiter, `/agent-reports/submission/${id}/${agent.id}`, { method: "POST" });
  assert.equal(report.answers.length, 2);

  // From now on by itself, for what comes from now on. Nothing else about the agent changes.
  await change(agent, { trigger: ON_SUBMISSION });
  const now = await read(agent);
  assert.deepEqual([now.name, now.version, now.trigger.event_type], ["By Hand", 1, "submission.created"]);
  await answered("submission", await apply("Loud Job"), agent);
  // And back again. What it did stays.
  await change(agent, { trigger: null });
  assert.equal((await read(agent)).trigger, null);
  assert.equal((await runsOf(recruiter, (await ownOf(agent)).id)).length, 1);
  const last = await apply("Quiet Again");
  await settle();
  assert.equal((await onPage("submission", last, agent)).answered_at, null);
});

test("an agent that is off starts nothing, and goes on as before once it is on again", async () => {
  const agent = await save(agentInput("Switched", { trigger: ON_SUBMISSION }));
  await change(agent, { is_active: false });
  assert.equal((await ownOf(agent)).is_active, false);
  const missed = await apply("While It Was Off");
  await settle();
  assert.equal(asked.filter((text) => text.includes("While It Was Off")).length, 0);
  await change(agent, { is_active: true });
  assert.deepEqual([(await ownOf(agent)).is_active, (await read(agent)).trigger.tell_me], [true, true]);
  await answered("submission", await apply("After It Was On"), agent);
  assert.equal((await onPage("submission", missed, agent)).answered_at, null);

  // Its name goes along, and so do its new answers.
  const { content } = agentInput("");
  await change(agent, {
    name: "Renamed",
    content: { ...content, answers: [{ key: "score", label: "Score", type: "number" }] },
  });
  const own = await ownOf(agent);
  assert.equal(own.name, "Renamed");
  assert.deepEqual(
    own.actions[0].keep.map(({ key }) => key),
    ["score"],
  );
  answer = () => ({ score: 80 });
  const id = await apply("New Answers");
  assert.equal((await answered("submission", id, agent)).answers[0].value, "80");
  answer = () => ({ fit: "Strong", why: "Knows SQL." });

  await get(recruiter, `/automation-templates/${agent.id}`, { method: "DELETE" });
  assert.equal(await ownOf(agent), undefined);
  assert.equal((await runSql("SELECT id FROM automation_versions WHERE item_id = ?", [own.id])).length, 0);
});

test("its start is set with the agent, not as an event", async () => {
  const agent = await save(agentInput("Settled", { trigger: ON_SUBMISSION }));
  const { id } = await ownOf(agent);
  const belongs = '409 This belongs to the agent "Settled". Change it in AI Workbench.';
  assert.equal(await refusal(`/automations/${id}`, put({ is_active: false })), belongs);
  assert.equal(await refusal(`/automations/${id}`, { method: "DELETE" }), belongs);

  // An event of somebody's own still holds on to the agent.
  const { automation } = await get(recruiter, "/automations", {
    json: {
      name: "My Event",
      event_type: "submission.created",
      is_active: true,
      actions: [{ kind: "agent", agent_id: agent.id }],
    },
  });
  assert.deepEqual((await read(agent)).used_by, ["My Event"]);
  assert.match(await refusal(`/automation-templates/${agent.id}`, put({ is_active: false })), /^409 .*My Event/);
  await get(recruiter, `/automations/${automation.id}`, { method: "DELETE" });
  await change(agent, { is_active: false });

  const wrong = (trigger, module) =>
    refusal("/automation-templates", { json: agentInput("Wrong", { trigger, module }) });
  assert.match(await wrong({ event_type: "no.such" }), /^400 Choose what starts the agent/);
  assert.match(await wrong({ event_type: "job.created" }), /^400 This can't start the agent/);
  assert.match(await wrong({ event_type: "job.deleted" }, "job"), /^400 This can't start the agent/);
  assert.match(await wrong({ event_type: "interview.time" }), /^400 Choose when it has to happen/);
  assert.match(await wrong("always"), /^400 Choose when the agent runs/);
  const colleague = await newAccount("recruiter");
  const { eventType } = await get(colleague.token, "/automation-event-types", {
    json: { name: "Theirs", module: "submission", field: "status" },
  });
  assert.match(await wrong({ event_type: `custom:${eventType.id}` }), /^400 Choose what starts the agent/);
  assert.equal(
    (await get(recruiter, "/automation-templates")).templates.some(({ name }) => name === "Wrong"),
    false,
  );
});

test("every ready-made agent can be saved with the start that is suggested for it", async () => {
  const { starters } = await get(recruiter, "/automation-templates");
  const { usual_starts, events } = await get(recruiter, "/automations/catalogue");
  for (const [module, { event_type }] of Object.entries(usual_starts)) {
    assert.equal(events.find(({ type }) => type === event_type)?.module, module);
  }
  for (const { start, purpose: _purpose, ...starter } of starters.filter(({ kind }) => kind === "agent")) {
    const trigger = { ...(start ?? usual_starts[starter.module]), tell_me: false };
    const agent = await save({ ...starter, trigger });
    assert.equal((await read(agent)).trigger.event_type, trigger.event_type, starter.name);
    await get(recruiter, `/automation-templates/${agent.id}`, { method: "DELETE" });
  }
});

test("a resume starts an agent, which reads it", async () => {
  const agent = await save(
    agentInput("Resume Reader", {
      module: "candidate",
      readings: ["candidate.career", "candidate.resume"],
      trigger: { event_type: "candidate.resume_uploaded" },
    }),
  );
  const form = (text, name = "resume.txt", type = "text/plain") => {
    const all = new FormData();
    all.set("resume", new Blob([text], { type }), name);
    return all;
  };
  const about = (part) => asked.filter((text) => text.includes(part));

  // Added by a recruiter with a resume: one start, with the whole resume. The end counts as well.
  resume = {
    name: "Greta Long",
    email: "greta.trigger@example.com",
    skills: [],
    education: [],
    experience: [],
    certifications: [],
  };
  const long = `Greta sailed around the world.\n${"She wrote software. ".repeat(600)}\nFirst job: lighthouse keeper.`;
  const { candidate: greta } = await get(recruiter, "/candidate-search/parse-resume", { form: form(long) });
  await answered("candidate", greta.id, agent);
  await settle();
  assert.equal(about("Greta sailed").length, 1);
  assert.match(about("Greta sailed")[0], /lighthouse keeper/);

  // A newer one of hers starts it again. The page shows the last answer.
  answer = () => ({ fit: "Weak", why: "Prefers the sea." });
  await get(recruiter, `/candidate-search/${greta.id}/resumes`, { form: form("Greta is a captain now.") });
  await until("the second answer", async () =>
    (await onPage("candidate", greta.id, agent)).answers.some(({ value }) => value === "Prefers the sea."),
  );
  // It read the new one, although the first is still her primary one, which is what everyone else reads.
  assert.match(asked.at(-1), /captain now/);
  assert.doesNotMatch(asked.at(-1), /lighthouse/);
  await get(recruiter, `/agent-reports/candidate/${greta.id}/${agent.id}`, { method: "POST" });
  assert.match(asked.at(-1), /lighthouse/);
  answer = () => ({ fit: "Strong", why: "Knows SQL." });

  // Another change of her profile is no resume.
  const before = asked.length;
  await get(recruiter, `/candidate-search/${greta.id}`, put({ location: "Oslo" }));
  await settle();
  assert.equal(asked.length, before);
  await change(agent, { is_active: false });
});

test("several quick changes get one answer, about the last of them", async () => {
  const agent = await save(agentInput("Careful", { module: "job", trigger: { event_type: "job.changed" } }));
  const job = await newJob("First Title");
  for (const title of ["Second Title", "Third Title"]) {
    await get(recruiter, `/recruiter/jobs/${job.id}`, put({ title }));
  }
  const own = await ownOf(agent);
  const runs = await until("both runs", async () => {
    const found = await runsOf(recruiter, own.id);
    return found.length === 2 && found;
  });
  // Until then the page says that it is on its way.
  assert.deepEqual((await onPage("job", job.id, agent)).started, { at: null, why: null });
  for (const { id } of runs) {
    const [step] = (await get(recruiter, `/automation-runs/${id}`)).run.steps;
    await get(recruiter, `/automation-outputs/${step.id}/run-now`, { method: "POST" });
  }
  await answered("job", job.id, agent);
  await until("both to be over", async () =>
    (await runsOf(recruiter, own.id)).every(({ status }) => status === "done" || status === "skipped"),
  );
  assert.deepEqual((await runsOf(recruiter, own.id)).map(({ status }) => status).toSorted(), ["done", "skipped"]);
  const questions = asked.filter((text) => text.includes(job.job_id));
  assert.equal(questions.length, 1);
  assert.match(questions[0], /"title": "Third Title"/);
  await change(agent, { is_active: false });
});

test("it also starts when it is time, such as a day before an interview", async () => {
  const agent = await save(
    agentInput("Prepared", {
      module: "interview",
      trigger: { event_type: "interview.time", timing: { amount: 1, unit: "days", direction: "before" } },
    }),
  );
  const submission = await apply("Interview Soon");
  await get(recruiter, `/recruiter/submissions/${submission}/interviews`, {
    json: { interview_type: "video", scheduled_at: new Date(Date.now() + 20 * 3_600_000).toISOString() },
  });
  const [{ id }] = await runSql("SELECT id FROM interviews WHERE submission_id = ?", [submission]);
  await answered("interview", id, agent);
  await settle();
  assert.equal((await runsOf(recruiter, (await ownOf(agent)).id)).length, 1);
  await change(agent, { is_active: false });
});

test("a slow AI doesn't hold up anything else", async () => {
  const agent = await save(agentInput("Slow", { trigger: { event_type: "submission.created" } }));
  const { automation } = await get(recruiter, "/automations", {
    json: {
      name: "Quick",
      event_type: "submission.created",
      is_active: true,
      actions: [{ kind: "notice", to: "me", title: "Quick notice: {{job.title}}" }],
    },
  });
  ai.wait = 3000;
  const ids = [];
  for (let number = 1; number <= 7; number++) ids.push(await apply(`Rush ${number}`));
  await until("all notices", async () => (await notices("Quick notice: Rush")).length === 7);
  const reports = await Promise.all(ids.map((id) => onPage("submission", id, agent)));
  assert(reports.some(({ answered_at, started }) => !answered_at && started && !started.at));
  ai.wait = 0;
  for (const id of ids) await answered("submission", id, agent);
  await get(recruiter, `/automations/${automation.id}`, { method: "DELETE" });
  await change(agent, { is_active: false });
});

test("when it doesn't work, the page and the bell say so, but the bell only once a day", async () => {
  const agent = await save(agentInput("Unlucky", { trigger: { event_type: "submission.created" } }));
  answer = () => ({ fit: null, why: "" });
  const first = await apply("Bad Luck");
  const failed = async (id) =>
    until("the problem", async () => {
      const report = await onPage("submission", id, agent);
      return report.problem && report;
    });
  assert.equal((await failed(first)).problem.title, "The AI gave no answer");
  await failed(await apply("More Bad Luck"));
  assert.equal((await notices("Didn't work: Unlucky")).length, 1);
  assert.equal((await read(agent)).results.failed, 2);

  // Done again from Event Manager, the page has the answer.
  answer = () => ({ fit: "Strong", why: "Better luck." });
  const runs = await runsOf(recruiter, (await ownOf(agent)).id);
  for (const run of runs) await get(recruiter, `/automation-runs/${run.id}/retry`, { method: "POST" });
  const report = await answered("submission", first, agent);
  assert.deepEqual([report.problem, report.answers[1].value], [null, "Better luck."]);
  await change(agent, { is_active: false });
});

test("everyone's agents start for the records that they may see, and answer them alone", async () => {
  const colleague = await newAccount("recruiter");
  const theirs = await save(agentInput("Theirs", { trigger: ON_SUBMISSION }), colleague.token);
  const mine = await save(agentInput("Mine", { trigger: ON_SUBMISSION }));
  const id = await apply("Whose Job");
  await answered("submission", id, mine);
  const seen = await call(colleague.token, `/agent-reports/submission/${id}`);
  if (seen.status === 200) {
    assert.deepEqual(
      seen.body.data.reports.map(({ agent }) => agent.id),
      [theirs.id],
    );
  } else {
    await settle();
    assert.equal(asked.filter((text) => text.includes("Whose Job")).length, 1);
  }
  await change(mine, { is_active: false });
});

test("a start that waits survives a restart of the server", async () => {
  const agent = await save(agentInput("Patient", { trigger: { event_type: "submission.created" } }));
  ai.wait = 1500;
  const id = await apply("Before the Update");
  await settle();
  await restart();
  ai.wait = 0;
  // What the old server had taken becomes free after two minutes.
  await runSql("UPDATE automation_steps SET locked_until = NULL WHERE status = 'waiting'");
  await answered("submission", id, agent);
});
