import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { startMailServer, startServer } from "./helpers.mjs";

/*
 * What the AI reads from a job text or a resume, and what is saved of it. Run it
 * on Postgres too: only that refuses what doesn't fit in a table.
 */

let says = () => ({});
let questions = [];
const ai = createServer((request, reply) => {
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    questions.push(body);
    const text = JSON.stringify(says());
    reply
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] }));
  });
});
await new Promise((resolve) => ai.listen(0, "127.0.0.1", resolve));
after(() => ai.close());

const { settings } = await startMailServer();
const { call, get, recruiter } = await startServer({
  ...settings,
  GEMINI_API_KEY: "AIza-only-for-the-tests-1",
  GEMINI_BASE_URL: `http://127.0.0.1:${ai.address().port}`,
});

const LONG = "Köln, ".repeat(200);
const JOB = {
  title: "Java Developer",
  company_name: "Northwind Retail",
  location: "Pune",
  city: "Pune",
  state: "Maharashtra",
  country: "IN",
  job_type: "contract",
  salary_min: 1500000,
  salary_max: 2000000,
  salary_period: "year",
  salary_currency: "INR",
  experience_min_years: 5,
  experience_max_years: 8,
  required_skills: ["Java", "Kafka"],
  preferred_skills: ["AWS"],
  education_requirements: "Any degree",
  description: "Build the payments",
  positions_available: 2,
};
const readJob = async (answer) => {
  says = () => answer;
  const { status, body } = await call(recruiter, "/jobs/parse-text", { json: { text: "We look for someone" } });
  assert.equal(status, 201, body?.message);
  return body.data.job;
};
const upload = (name) => {
  const form = new FormData();
  form.set("resume", new Blob([`${name} knows React`], { type: "text/plain" }), `${name}.txt`);
  return form;
};

test("a job text becomes a draft with exactly what was read", async () => {
  const job = await readJob(JOB);
  const kept = ["title", "company_name", "location", "city", "state", "job_type", "salary_currency", "description"];
  for (const name of kept) assert.equal(job[name], JOB[name], name);
  assert.deepEqual([Number(job.salary_min), Number(job.salary_max)], [1500000, 2000000]);
  assert.deepEqual([job.experience_min, job.experience_max, job.positions_available], [5, 8, 2]);
  assert.deepEqual([job.required_skills, job.preferred_skills], [JOB.required_skills, JOB.preferred_skills]);
  assert.deepEqual([job.country, job.status], ["India", "draft"]);
});

test("at most five skills are primary, and the others stay in their order", async () => {
  const required_skills = ["React", "Node.js", "TypeScript", "AWS", "SQL", "Docker", "Git"];
  const job = await readJob({ ...JOB, required_skills, preferred_skills: ["Figma", "React"] });
  assert.deepEqual(job.required_skills, ["React", "Node.js", "TypeScript", "AWS", "SQL"]);
  assert.deepEqual(job.preferred_skills, ["Docker", "Git", "Figma"]);
  assert.match(questions.at(-1), /never more than 5/);
});

test("the client's number is read, and a posting that is here already is told instead of added twice", async () => {
  const json = { text: "We look for someone" };
  says = () => ({ ...JOB, client_job_id: "NW-2041" });
  const first = await get(recruiter, "/jobs/parse-text", { json });
  assert.deepEqual([first.job.client_job_id, first.taken_number], ["NW-2041", undefined]);
  const second = await get(recruiter, "/jobs/parse-text", { json });
  assert.deepEqual([second.job.client_job_id, second.taken_number], [null, "NW-2041"]);
});

test("pay is named as the posting does, and is in the money of the country", async () => {
  const period = async (fields) => (await readJob({ ...JOB, job_type: "full_time", ...fields })).salary_period;
  assert.equal(await period({ salary_period: "month" }), "month");
  assert.equal(await period({ salary_period: "year" }), "year");
  assert.equal(await period({ salary_period: "week" }), "year");
  // Without an amount it is as in a new job: by the month when it is full time.
  assert.equal(await period({ salary_min: null, salary_max: null }), "month");
  assert.equal(await period({ salary_min: null, salary_max: null, job_type: "contract" }), "year");

  const money = async (country) => (await readJob({ ...JOB, country, salary_currency: null })).salary_currency;
  assert.deepEqual([await money("IN"), await money("DE"), await money(null)], ["INR", "EUR", "USD"]);
});

test("the country can come as two letters or by its name", async () => {
  const countries = [];
  for (const country of ["de", "Germany", "TR", null]) countries.push((await readJob({ ...JOB, country })).country);
  assert.deepEqual(countries, ["Germany", "Germany", "Turkey", "United States"]);
});

test("pay is kept for a year, whatever it was written for", async () => {
  const cases = [
    ["month", 15000, 18000, 180000, 216000],
    ["hour", 65, 75, 135200, 156000],
    ["day", 400, null, 104000, null],
    [null, 1800000, 2400000, 1800000, 2400000],
  ];
  for (const [salary_period, salary_min, salary_max, ...wanted] of cases) {
    const job = await readJob({ ...JOB, salary_period, salary_min, salary_max });
    const kept = [job.salary_min, job.salary_max].map((amount) => (amount === null ? null : Number(amount)));
    assert.deepEqual(kept, wanted, `a ${salary_period}`);
  }
});

test("a text without a job in it makes no job", async () => {
  const count = async () => (await get(recruiter, "/recruiter/jobs")).pagination.totalItems;
  const before = await count();
  says = () => ({ title: null, location: null, required_skills: [], description: "" });
  const { status, body } = await call(recruiter, "/jobs/parse-text", { json: { text: "https://example.com/jobs/1" } });
  assert.equal(status, 422);
  assert.match(body.message, /No job was found in this text\. Paste the job description itself/);
  const form = new FormData();
  form.set("job_description", new Blob(["Our menu for the week"], { type: "text/plain" }), "menu.txt");
  const file = await call(recruiter, "/jobs/parse", { form });
  assert.deepEqual([file.status, /No job was found in this file/.test(file.body.message)], [422, true]);
  assert.equal(await count(), before);

  says = () => JOB;
  const good = new FormData();
  good.set("job_description", new Blob(["We look for someone"], { type: "text/plain" }), "java.txt");
  const { job } = await get(recruiter, "/jobs/parse", { form: good });
  assert.deepEqual([job.title, job.attachments[0].name], ["Java Developer", "java.txt"]);
});

test("a job text that says too much is saved in a form that the database can keep", async () => {
  const job = await readJob({
    ...JOB,
    title: LONG,
    company_name: LONG,
    location: LONG,
    city: LONG,
    state: LONG,
    country: LONG,
    salary_min: 9e15,
    salary_max: -4,
    salary_currency: "Rupees",
    experience_min_years: 1.5,
    experience_max_years: 2.5,
    positions_available: 2.4,
    education_requirements: LONG.repeat(20),
    required_skills: [LONG, "React"],
  });
  assert.deepEqual([job.experience_min, job.experience_max, job.positions_available], [1, 3, 2]);
  assert.deepEqual([job.salary_min ?? null, job.salary_max ?? null, job.salary_currency], [null, null, "USD"]);
  assert.ok(job.title.startsWith("Köln") && job.title.length <= 200);
  assert.equal(job.required_skills[1], "React");
});

test("a resume is saved with all its parts, also when some of them are too long or too large", async () => {
  says = () => ({
    name: "Greta Long",
    email: "greta.long@example.com",
    phone: "+49 151 2345678",
    location: "Köln",
    linkedin_url: "linkedin.com/in/greta",
    total_experience_years: 12.5,
    expected_salary: 62000,
    salary_currency: "EUR",
    skills: [{ name: "React", category: "technical" }],
    education: [{ degree: "Kauffrau", institution: "IHK Köln", start_date: "2011", end_date: "2014" }],
    experience: [{ employer: "Weißbach", title: "Buchhalterin", start_date: "2019-03", is_current: true }],
    certifications: [],
    summary: "Accountant",
  });
  questions = [];
  const { candidate: greta } = await get(recruiter, "/candidate-search/parse-resume", { form: upload("greta") });
  assert.deepEqual([greta.first_name, greta.location, greta.experience_years], ["Greta", "Köln", 13]);
  assert.equal(greta.linkedin_url, "https://linkedin.com/in/greta");
  assert.equal(greta.experiences[0].company_name, "Weißbach");
  // Without the date, "until now" ends in the year in which the model was made.
  assert.ok(questions.some((question) => /Today is \d{4}-\d\d-\d\d/.test(question)));

  says = () => ({
    name: `Hanna ${LONG}`,
    email: "hanna.long@example.com",
    phone: LONG,
    location: LONG,
    linkedin_url: `linkedin.com/in/${"x".repeat(400)}`,
    portfolio_url: `example.com/${"y".repeat(400)}`,
    current_employer: LONG,
    current_job_title: LONG,
    total_experience_years: 70,
    expected_salary: 9e15,
    salary_currency: "Euro",
    notice_period: LONG,
    skills: [{ name: LONG, category: "technical" }],
    education: [{ degree: LONG, institution: LONG, field: LONG, grade: LONG, start_date: "sometime", end_date: LONG }],
    experience: [{ employer: LONG, title: LONG, location: LONG, start_date: "2020", end_date: "soon" }],
    certifications: [LONG],
    summary: LONG.repeat(20),
  });
  const { candidate: hanna } = await get(recruiter, "/candidate-search/parse-resume", { form: upload("hanna") });
  assert.deepEqual(
    [hanna.first_name, hanna.linkedin_url ?? null, hanna.expected_salary ?? null],
    ["Hanna", null, null],
  );
  assert.equal(hanna.experiences.length, 1);
});

test("a resume without an email address becomes a draft, until somebody adds the address", async () => {
  const resume = (name, more) => () => ({
    name,
    skills: [],
    education: [],
    experience: [],
    certifications: [],
    ...more,
  });
  const read = (name) => call(recruiter, "/candidate-search/parse-resume", { form: upload(name) });
  const drafts = async () =>
    (await get(recruiter, "/candidate-search/search?stage=draft")).candidates.map(({ first_name }) => first_name);
  const change = (id, json) => call(recruiter, `/candidate-search/${id}`, { method: "PUT", json });

  says = resume("Ivo Rossi", { phone: "+39 312 345 6789", location: "Milan" });
  const { status, body } = await read("ivo");
  assert.equal(status, 201, body.message);
  const { candidate: ivo } = body.data;
  assert.deepEqual([ivo.first_name, ivo.last_name, ivo.user.email, ivo.location], ["Ivo", "Rossi", null, "Milan"]);
  // Any number of them can be without one, and an address that no email can go to is none.
  says = resume(null, { email: "jana (at) mail", skills: [{ name: "Excel", category: "technical" }] });
  const { candidate: jana } = await get(recruiter, "/candidate-search/parse-resume", { form: upload("jana") });
  assert.deepEqual([jana.first_name, jana.last_name, jana.user.email], ["Unnamed", "Candidate", null]);
  assert.deepEqual((await drafts()).toSorted(), ["Ivo", "Unnamed"]);
  assert.equal((await get(recruiter, "/candidate-search/stats")).draftCount, 2);

  // It works like any other candidate, apart from emails.
  assert.equal((await get(recruiter, `/candidate-search/${ivo.id}`)).candidate.resumes.length, 1);
  assert.equal((await get(recruiter, `/emails/receivers/${ivo.id}`)).receiver.has_email, false);
  assert.equal((await change(ivo.id, { location: "Rome", email: null })).status, 200);

  for (const [email, answer] of [
    ["ivo at mail", 400],
    ["greta.long@example.com", 409],
    ["Ivo@Example.com", 200],
    // The same again changes nothing, and another one isn't possible: he signs in with it now.
    ["ivo@example.com", 200],
    ["other@example.com", 400],
  ])
    assert.equal((await change(ivo.id, { email })).status, answer, email);
  const { candidate: whole } = await get(recruiter, `/candidate-search/${ivo.id}`);
  assert.deepEqual([whole.user.email, whole.location], ["ivo@example.com", "Rome"]);
  assert.deepEqual(await drafts(), ["Unnamed"]);
  says = resume("Ivo Rossi", { email: "ivo@example.com" });
  assert.equal((await read("ivo")).status, 409);
});

test("the list shows the latest work of each candidate first", async () => {
  for (const [name, first, last] of [
    ["olga", "Cook", "Chef"],
    ["piet", "Clerk", "Buyer"],
  ]) {
    says = () => ({
      name: `${name} Listed`,
      email: `${name}@example.com`,
      skills: [],
      education: [],
      certifications: [],
      experience: [
        { employer: "Now", title: last, start_date: "2021-04", is_current: true },
        { employer: "Then", title: first, start_date: "2016", end_date: "2021" },
      ],
    });
    await get(recruiter, "/candidate-search/parse-resume", { form: upload(name) });
  }
  const { candidates } = await get(recruiter, "/candidate-search/search?search=Listed");
  const titles = candidates.map(({ experiences }) => experiences.map(({ job_title }) => job_title).join());
  assert.deepEqual(titles.toSorted(), ["Buyer,Clerk", "Chef,Cook"]);
});
