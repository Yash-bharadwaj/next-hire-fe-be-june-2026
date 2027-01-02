import assert from "node:assert/strict";
import { test } from "node:test";
import { startAiStandIn } from "./aiStandIn.mjs";
import { startMailServer, startServer } from "./helpers.mjs";

/*
 * What a recruiter fills in from the first resume to the first day at work:
 * whole profiles, interviews with their questions and tasks, and the pay and
 * documents of a placement. And searches that help without AI too.
 */

const ai = await startAiStandIn();
const { mails, settings } = await startMailServer();
const { call, get, newAccount, newCompany, runSql, recruiter, candidate } = await startServer({
  ...settings,
  ...ai.settings,
  GEMINI_API_KEY: "AIza-key-of-the-host-0000",
  AI_RATE_LIMIT_MAX: "100000",
});

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days) => new Date(Date.now() + days * DAY).toISOString();
const put = (json) => ({ method: "PUT", json });
const refusal = async (...request) => {
  const { status, body } = await call(...request);
  return `${status} ${body.message}`;
};
const until = async (what, check) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`waited too long: ${what}`);
};
const plain = (mail) => mail.replace(/=\r\n/g, "").replace(/=3D/g, "=");

let count = 0;
const newJob = (more = {}, token = recruiter) =>
  get(token, "/recruiter/jobs", {
    json: {
      title: "Welder",
      description: "Text",
      company_name: "Acme",
      location: "Pune",
      job_type: "full_time",
      status: "active",
      ...more,
    },
  });
const newPerson = async (more = {}, token = recruiter) =>
  (
    await get(token, "/candidate-search", {
      json: { email: `welder${++count}@example.com`, first_name: "Wanda", last_name: `Number${count}`, ...more },
    })
  ).candidate;
const newSubmission = async (job) => {
  const person = await newPerson();
  const { added } = await get(recruiter, `/recruiter/jobs/${job.id}/source-candidates`, {
    json: { candidate_ids: [person.id] },
  });
  return { id: added[0].id, person };
};
const plan = async (submission, more = {}) =>
  (
    await get(recruiter, "/interviews", {
      json: { submission_id: submission.id, scheduled_at: inDays(2), interview_type: "video", ...more },
    })
  ).interview;
const change = (interview, json) => get(recruiter, `/interviews/${interview.id}`, put(json));
const myTasks = async (query = "") =>
  (await get(recruiter, `/recruiter/tasks?assigned_to_me=true&limit=100${query}`)).tasks;

test("a whole profile is saved in one go: what is gone is removed, the rest keeps its place", async () => {
  const person = await newPerson();
  const path = `/candidate-search/${person.id}`;
  const read = async () => (await get(recruiter, path)).candidate;
  await get(
    recruiter,
    path,
    put({
      bio: "Welds",
      candidateSkills: [{ skill_name: "TIG", is_primary: true }, { skill_name: "MIG" }],
      experiences: [{ job_title: "Welder", company_name: "Acme", start_date: "2020-01-01", is_current: true }],
      education: [{ institution_name: "ITI Pune", degree: "Diploma" }],
    }),
  );
  const first = await read();
  const tig = first.candidateSkills.find(({ skill_name }) => skill_name === "TIG");
  assert.deepEqual([first.candidateSkills.length, first.experiences.length, first.education.length], [2, 1, 1]);

  await get(
    recruiter,
    path,
    put({ candidateSkills: [{ ...tig, years_of_experience: 4 }, { skill_name: "Arc" }], education: [] }),
  );
  const second = await read();
  assert.deepEqual(second.candidateSkills.map(({ skill_name }) => skill_name).toSorted(), ["Arc", "TIG"]);
  const same = second.candidateSkills.find(({ id }) => id === tig.id);
  assert.equal(same.years_of_experience, 4);
  assert.deepEqual([second.education.length, second.experiences.length, second.bio], [0, 1, "Welds"]);
  assert.deepEqual(second.skills.toSorted(), ["Arc", "TIG"]);

  // One mistake, and nothing of it is saved.
  const wrong = put({ bio: "New", candidateSkills: [{ skill_name: "TIG" }, { skill_name: "tig" }] });
  assert.match(await refusal(recruiter, path, wrong), /^400 The skill tig is in the list twice/);
  const after = await read();
  assert.deepEqual([after.bio, after.candidateSkills.length], ["Welds", 2]);
  const { token: stranger } = await newCompany();
  assert.ok((await call(stranger, path, put({ bio: "x" }))).status >= 403);
});

test("a submission keeps what was agreed, and only for those who work on it", async () => {
  const { id } = await newSubmission(await newJob());
  const path = `/recruiter/submissions/${id}`;
  await get(recruiter, path, put({ expected_salary: 50000, availability_date: "2030-05-01", cover_letter: "Hello" }));
  const { submission } = await get(recruiter, path);
  assert.equal(Number(submission.expected_salary), 50000);
  assert.equal(submission.cover_letter, "Hello");
  assert.match(submission.availability_date, /^2030-05-01/);
  assert.equal((await call(recruiter, path, put({ expected_salary: -1 }))).status, 400);
  assert.equal((await call(candidate, path, put({ cover_letter: "x" }))).status, 403);
  const { token: stranger } = await newCompany();
  assert.ok((await call(stranger, path, put({ cover_letter: "x" }))).status >= 403);
});

test("someone without an account can hold an interview, and gets every change by email", async () => {
  const { id } = await newSubmission(await newJob({ title: "Guest job" }));
  const to = "manager@client-of-ours.example.com";
  const mailsTo = (address) => mails.filter((mail) => new RegExp(`^To:.*${address}`, "im").test(mail)).map(plain);
  const interview = await plan(
    { id },
    { interviewer_email: to, interviewer_name: "Mona Manager", meeting_link: "https://meet.example.com/abc" },
  );
  assert.deepEqual([interview.interviewer_email, interview.interviewer_name], [to, "Mona Manager"]);
  const [invitation] = await until("the invitation", () => mailsTo(to).length === 1 && mailsTo(to));
  assert.match(invitation, /Hi Mona/);
  assert.match(invitation, /text\/calendar/);
  assert.match(invitation, /meet\.example\.com\/abc/);

  await change(interview, { scheduled_at: inDays(3) });
  const moved = await until("the change", () => mailsTo(to)[1]);
  assert.match(moved, /Subject: Updated/);

  // Somebody else holds it now: one hears that it is off, the other one is invited.
  await change(interview, { interviewer_email: "other@client-of-ours.example.com", interviewer_name: "" });
  assert.match(await until("the end for the first", () => mailsTo(to)[2]), /Subject: Cancelled/);
  await until("the invitation of the second", () => mailsTo("other@client-of-ours.example.com")[0]);
  assert.match(await refusal(recruiter, `/interviews/${interview.id}`, put({ interviewer_email: "nobody" })), /^400/);
});

test("a planned interview is a task for its recruiter at its own time, and follows it", async () => {
  const { id } = await newSubmission(await newJob({ title: "Task job" }));
  const at = inDays(2);
  const interview = await plan({ id }, { scheduled_at: at });
  const task = async () => (await myTasks()).find(({ interview_id }) => interview_id === interview.id);
  const first = await task();
  assert.match(first.title, /^Interview: Wanda Number\d+ for Task job$/);
  assert.equal(new Date(first.due_date).getTime(), new Date(at).getTime());
  assert.equal(first.status, "not_started");

  const later = inDays(4);
  await change(interview, { scheduled_at: later });
  assert.equal(new Date((await task()).due_date).getTime(), new Date(later).getTime());
  const isOpen = async () => (await myTasks("&open=true")).some(({ interview_id }) => interview_id === interview.id);
  assert.equal(await isOpen(), true);
  await change(interview, { status: "completed" });
  assert.deepEqual([(await task()).status, await isOpen()], ["completed", false]);

  const called_off = await plan({ id }, { scheduled_at: inDays(5) });
  await change(called_off, { status: "cancelled" });
  const off = (await myTasks()).find(({ interview_id }) => interview_id === called_off.id);
  assert.equal(off.status, "not_applicable");
  assert.equal((await myTasks()).filter(({ interview_id }) => interview_id === interview.id).length, 1);
});

test("tasks come in the order in which they are due, and those without a day last", async () => {
  const { token } = await newAccount("recruiter");
  for (const [title, due_date] of [["Some day"], ["Later", inDays(9)], ["Soon", inDays(1)]]) {
    await get(token, "/recruiter/tasks", { json: { title, due_date } });
  }
  const { tasks } = await get(token, "/recruiter/tasks?assigned_to_me=true&open=true");
  assert.deepEqual(
    tasks.map(({ title }) => title),
    ["Soon", "Later", "Some day"],
  );
});

test("an interview keeps its questions, and AI suggests some and sums up, without the candidate seeing any", async () => {
  const [{ id }] = (await get(candidate, "/interviews")).interviews;
  const path = `/interviews/${id}`;
  ai.says = ({ rules }) =>
    rules.startsWith("You are an experienced interviewer")
      ? { questions: ["What did you weld last?", " "] }
      : { summary: "Knows the work." };
  const { questions } = await get(recruiter, `${path}/suggest-questions`, { method: "POST" });
  assert.deepEqual(questions, ["What did you weld last?"]);
  assert.ok(!(await get(recruiter, path)).interview.questions?.length, "a suggestion isn't saved");

  await get(recruiter, path, put({ questions: [{ question: questions[0], answer: "A bridge SECRET", rating: 4 }] }));
  const { summary } = await get(recruiter, `${path}/suggest-summary`, { method: "POST" });
  await get(recruiter, path, put({ summary }));
  const { interview } = await get(recruiter, path);
  assert.deepEqual([interview.questions[0].rating, interview.summary], [4, "Knows the work."]);
  const seen = await call(candidate, path);
  assert.equal(seen.status, 200);
  assert.doesNotMatch(seen.text, /SECRET|Knows the work/);
  assert.equal((await call(candidate, `${path}/suggest-questions`, { method: "POST" })).status, 403);
});

test("a company designs its kinds of employment, and a placement gets its own copy", async () => {
  const owner = await newCompany();
  const types = async (token) => (await get(token, "/company/placement-types")).placement_types;
  assert.ok((await types(owner.token)).length >= 5);
  const own = {
    name: "Full Time - Pune",
    placement_type: "permanent",
    country: "India",
    pay_period: "year",
    compensation: [{ name: "Basic", kind: "earning", basis: "percent", value: 50 }],
    documents: [{ name: "PAN Card", required: true }],
  };
  const save = (token, list) => call(token, "/company/placement-types", put({ placement_types: list }));
  assert.equal((await save(owner.token, [own])).status, 200);
  assert.deepEqual(
    (await types(owner.token)).map(({ name }) => name),
    ["Full Time - Pune"],
  );
  assert.ok((await types(recruiter)).length >= 5, "another company keeps its own");
  assert.equal((await save(owner.token, [own, own])).status, 400);
  const { token: colleague } = await newAccount("recruiter");
  assert.equal((await save(colleague, [own])).status, 403);

  const { id } = await newSubmission(await newJob({ country: "India" }));
  await get(recruiter, `/recruiter/submissions/${id}/status`, put({ status: "offered" }));
  const placed = async () =>
    (await get(recruiter, "/placements?limit=100")).placements.find(({ submission_id }) => submission_id === id);
  const { placement } = await get(recruiter, `/placements/${(await placed()).id}`);
  assert.equal(placement.employment_type, "Full Time - India");
  assert.ok(placement.compensation.some(({ name }) => name === "HRA"));
  assert.ok(placement.onboarding_documents.every(({ status }) => status === "missing"));

  const path = `/placements/${placement.id}`;
  await get(
    recruiter,
    path,
    put({
      employment_type: "Own",
      compensation: [{ name: "Basic", kind: "earning", basis: "amount", value: 1000 }],
      onboarding_documents: [{ name: "PAN Card", required: true, status: "received" }],
    }),
  );
  const { placement: changed } = await get(recruiter, path);
  assert.deepEqual([changed.compensation.length, changed.onboarding_documents[0].status], [1, "received"]);
  const negative = put({ compensation: [{ name: "Basic", basis: "amount", value: -1 }] });
  assert.equal((await call(recruiter, path, negative)).status, 400);
});

const RESUME = {
  name: "Ravindra Kulkarni",
  email: null,
  phone: "+91 98450 77777",
  skills: [{ name: "ABAP", category: "technical" }],
  education: [],
  experience: [],
  certifications: [],
};
const upload = (token, path, more = {}) => {
  const form = new FormData();
  form.set("resume", new Blob([String.raw`{\rtf1\ansi Ravindra Kulkarni, ABAP\par}`]), "resume.doc");
  for (const [name, value] of Object.entries(more)) form.set(name, value);
  return call(token, path, { form });
};

test("a resume of somebody who is here asks first, and then replaces the resume or adds another person", async () => {
  ai.says = () => RESUME;
  const known = await newPerson({ first_name: "Ravindra", last_name: "Kulkarni", phone: "98450-77777" });
  const total = async () => (await get(recruiter, "/candidate-search/search?limit=1")).pagination.totalItems;
  const before = await total();
  ai.forget();
  const asked = await upload(recruiter, "/candidate-search/parse-resume");
  assert.equal(asked.status, 409);
  const [similar] = asked.body.data.similar;
  assert.deepEqual([similar.id, similar.score >= 95, asked.body.data.can_add], [known.id, true, true]);
  assert.ok(similar.reasons.includes("Same phone number") && similar.reasons.includes("Same name"));
  assert.equal(await total(), before, "nobody is added before a person decides");

  const replaced = await upload(recruiter, `/candidate-search/${known.id}/resumes`, { is_main: "true" });
  assert.ok(replaced.status < 300, replaced.text);
  const { candidate: now } = await get(recruiter, `/candidate-search/${known.id}`);
  assert.equal(now.resumes?.find(({ is_primary }) => is_primary)?.original_name ?? "resume.doc", "resume.doc");

  const added = await upload(recruiter, "/candidate-search/parse-resume", { add_anyway: "true" });
  assert.equal(added.status, 201, added.text);
  assert.equal(await total(), before + 1);
  const readings = ai
    .questions()
    .filter(({ question }) => JSON.stringify(question).includes("Ravindra Kulkarni, ABAP"));
  assert.equal(readings.length, 1, "the answer doesn't have the AI read it again");

  // Another company doesn't learn that they are here.
  const { token: stranger } = await newCompany();
  await runSql("UPDATE companies SET may_use_our_key = ? WHERE is_host = ?", [true, false]);
  assert.equal((await upload(stranger, "/candidate-search/parse-resume")).status, 201);

  // The same address can't be there twice.
  await newPerson({ email: "ravi@example.com", first_name: "R", last_name: "K" });
  ai.says = () => ({ ...RESUME, name: "Somebody Else", phone: null, email: "ravi@example.com" });
  const form = new FormData();
  form.set("resume", new Blob([String.raw`{\rtf1\ansi Other\par}`]), "other.doc");
  const taken = await call(recruiter, "/candidate-search/parse-resume", { form });
  assert.deepEqual([taken.status, taken.body.data.can_add], [409, false]);
});

test("the page of a client counts its jobs by status", async () => {
  const { businessPartner: client } = await get(recruiter, "/business-partners", {
    json: { name: "Counted Ltd", is_client: true },
  });
  for (const status of ["active", "active", "draft"]) await newJob({ business_partner_id: client.id, status });
  const figures = await get(recruiter, `/business-partners/${client.id}/detail-stats`);
  assert.deepEqual(figures.jobsByStatus, { active: 2, draft: 1 });
  assert.deepEqual(figures.revenue, {});
});

test("jobs are found by title, skill and place, and a range that isn't given hides none", async () => {
  const job = await newJob({
    title: "Zeppelin Pilot",
    location: "Friedrichshafen",
    required_skills: ["Ballooning"],
    salary_min: 50000,
    salary_max: 90000,
  });
  const finds = async (query) => (await get(recruiter, `/jobs?${query}`)).jobs.some(({ id }) => id === job.id);
  for (const query of [
    "search=zeppelin",
    "search=ballooning",
    "location=friedrichs",
    "search=zeppelin&salary_min=80000",
  ])
    assert.equal(await finds(query), true, query);
  assert.equal(await finds("search=zeppelin&experience_min=5"), true, "it doesn't say how much experience");
  assert.equal(await finds("search=zeppelin&salary_min=95000"), false);
  const draft = await newJob({ title: "Zeppelin Cook", status: "draft" });
  const mine = async (token) => (await get(token, "/jobs?search=zeppelin")).jobs.some(({ id }) => id === draft.id);
  assert.deepEqual([await mine(recruiter), await mine(candidate)], [true, false]);
});

test("without AI the search for candidates goes by words, and says so", async () => {
  const owner = await newCompany();
  await runSql("UPDATE companies SET may_use_our_key = ? WHERE is_host = ?", [false, false]);
  const person = await newPerson(
    { email: "glass@example.com", bio: "Blows glass", skills: ["Glassblowing"] },
    owner.token,
  );
  const { candidates, notice } = await get(owner.token, "/candidate-search/match-text", {
    json: { text: "Somebody for glassblowing" },
  });
  assert.deepEqual(
    candidates.map(({ id }) => id),
    [person.id],
  );
  assert.ok(notice.title && notice.advice);
});
