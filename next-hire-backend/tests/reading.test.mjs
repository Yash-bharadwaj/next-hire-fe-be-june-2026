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
