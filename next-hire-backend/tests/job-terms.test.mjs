import assert from "node:assert/strict";
import { test } from "node:test";
import { startMailServer, startServer } from "./helpers.mjs";

/*
 * What a job is agreed on: the client's own number for it, which only one job of
 * a company can have, how its pay is named, and what candidates may read of it.
 */

const { settings } = await startMailServer();
const { call, get, newAccount, newCompany, restart, runSql, recruiter, candidate, vendor } =
  await startServer(settings);

const put = (json) => ({ method: "PUT", json });
const JOB = {
  title: "Nurse",
  description: "Care for people",
  company_name: "City Hospital",
  location: "Pune, India",
  job_type: "full_time",
  status: "active",
};
const newJob = (fields = {}, token = recruiter) => get(token, "/recruiter/jobs", { json: { ...JOB, ...fields } });
const read = async (id, token = recruiter) => (await get(token, `/recruiter/jobs/${id}`)).job;
const TERMS = {
  client_job_id: "REQ-100",
  tax_terms: "TDS on Salary",
  payment_terms: "Monthly",
  expenses_paid: true,
  spoken_languages: "English, Hindi",
  documents_required: ["Resume", " Certifications ", "resume", ""],
};

test("the terms of a job are kept, changed and emptied", async () => {
  const { id } = await newJob(TERMS);
  const job = await read(id);
  assert.deepEqual(
    Object.keys(TERMS).map((name) => job[name]),
    ["REQ-100", "TDS on Salary", "Monthly", true, "English, Hindi", ["Resume", "Certifications"]],
  );
  const emptied = { client_job_id: null, tax_terms: null, documents_required: [], expenses_paid: false };
  const later = await get(recruiter, `/recruiter/jobs/${id}`, put(emptied));
  assert.deepEqual(
    [later.client_job_id, later.tax_terms, later.documents_required, later.expenses_paid, later.payment_terms],
    [null, null, [], false, "Monthly"],
  );
  for (const [wrong, message] of [
    [{ client_job_id: "x".repeat(101) }, /up to 100/],
    [{ salary_period: "week" }, /per month or per year/],
    [{ documents_required: "Resume" }, /up to 30 documents/],
  ]) {
    const { status, body } = await call(recruiter, `/recruiter/jobs/${id}`, put(wrong));
    assert.equal(status, 400, JSON.stringify(wrong));
    assert.match(JSON.stringify(body), message);
  }
});

test("pay is kept for a year and named by the month where a job is full time", async () => {
  const periodOf = async (fields) => (await newJob(fields)).salary_period;
  assert.equal(await periodOf({}), "month");
  assert.equal(await periodOf({ salary_min: 1200000, salary_max: 1800000 }), "year");
  assert.equal(await periodOf({ salary_min: 1200000, salary_period: "month" }), "month");
  assert.equal(await periodOf({ job_type: "contract" }), "year");
});

test("a client's number belongs to one job of a company", async () => {
  const first = await newJob({ client_job_id: "TC-7", title: "First" });
  const refused = await call(recruiter, "/recruiter/jobs", { json: { ...JOB, client_job_id: " tc-7 " } });
  assert.deepEqual([refused.status, refused.body.errors[0].field], [409, "client_job_id"]);
  assert.match(refused.body.message, /Another job has this Client Job ID already/);

  const second = await newJob({ title: "Second" });
  const { status } = await call(recruiter, `/recruiter/jobs/${second.id}`, put({ client_job_id: "TC-7" }));
  assert.equal(status, 409);
  // Its own number is no other job's.
  await get(recruiter, `/recruiter/jobs/${first.id}`, put({ client_job_id: "TC-7", title: "First again" }));
  // Any number of jobs can have none.
  await newJob({ client_job_id: "" });
  await newJob({ client_job_id: "" });

  const ask = (token, number, except = "") =>
    get(token, `/recruiter/jobs/with-client-number?client_job_id=${number}${except && `&except=${except}`}`);
  const FREE = { is_taken: false, may_open: false, job: null };
  const { job, may_open } = await ask(recruiter, "tc-7");
  assert.deepEqual([job.id, job.title, job.company_name], [first.id, "First again", "City Hospital"]);
  assert.equal(may_open, true);
  assert.equal(job.description, undefined, "only what tells which job it is");
  assert.deepEqual(await ask(recruiter, "TC-7", first.id), FREE);
  assert.deepEqual(await ask(recruiter, "TC-8"), FREE);

  // Another company has numbers of its own, and learns nothing about these.
  const { token: elsewhere } = await newCompany("owner@other.example.com");
  assert.deepEqual(await ask(elsewhere, "TC-7"), FREE);
  assert.equal((await newJob({ client_job_id: "TC-7" }, elsewhere)).client_job_id, "TC-7");
});

test("a confidential job keeps its number to itself, and says only that it is taken", async () => {
  await newJob({ client_job_id: "SECRET-1", title: "Next chief", is_confidential: true });
  const { token: colleague } = await newAccount("recruiter");
  const found = await get(colleague, "/recruiter/jobs/with-client-number?client_job_id=SECRET-1");
  assert.deepEqual(found, { is_taken: true, may_open: false, job: null });
  // Of any other job, a colleague who isn't on it reads which one it is, but can't open it.
  const { id } = await newJob({ client_job_id: "OPEN-1", title: "Night nurse" });
  const other = await get(colleague, "/recruiter/jobs/with-client-number?client_job_id=OPEN-1");
  assert.deepEqual([other.may_open, other.job.title], [false, "Night nurse"]);
  assert.equal((await call(colleague, `/recruiter/jobs/${id}`)).status, 403);
  const { status, body } = await call(colleague, "/recruiter/jobs", { json: { ...JOB, client_job_id: "SECRET-1" } });
  assert.equal(status, 409);
  assert.doesNotMatch(JSON.stringify(body), /chief|JOB-/i);
});

test("candidates, vendors and visitors read what they need, and nothing that is between us and the client", async () => {
  const { id } = await newJob({ ...TERMS, client_job_id: "REQ-200", external_description: "Join us" });
  for (const [who, token, path] of [
    ["a visitor", null, `/jobs/${id}/public`],
    ["a candidate", candidate, `/jobs/${id}`],
    ["a vendor", vendor, `/jobs/${id}`],
  ]) {
    const { job } = await get(token, path);
    assert.deepEqual(job.documents_required, ["Resume", "Certifications"], who);
    assert.equal(job.spoken_languages, "English, Hindi", who);
    for (const hidden of ["client_job_id", "tax_terms", "payment_terms", "expenses_paid"]) {
      assert.equal(job[hidden], undefined, `${who} sees ${hidden}`);
    }
  }
});

test("a location says in which country a job is, and names each when there are several", async () => {
  const find = async (text) =>
    (await get(recruiter, `/locations/find?text=${encodeURIComponent(text)}`)).map((place) =>
      [place.city, place.state, place.country].filter(Boolean).join(", "),
    );
  for (const [text, ...places] of [
    ["Pune", "Pune, Maharashtra, India"],
    ["hyderabad", "Hyderabad, Telangana, India", "Hyderabad, Sindh, Pakistan"],
    ["Hitech City, Hyderabad, Telangana", "Hyderabad, Telangana, India"],
    ["Bangalore", "Bengaluru, Karnataka, India"],
    // CA is California after a city there, and could be Canada without one.
    ["San Francisco, CA", "San Francisco, California, United States"],
    ["Remote, CA"],
    ["Remote - India", "India"],
    ["Remote, US", "United States"],
    ["London, UK", "London, England, United Kingdom"],
    // There are several in the United States, so no state is named.
    ["Austin", "Austin, United States"],
    ["Remote"],
    [" , "],
  ])
    assert.deepEqual(await find(text), places, text);
  assert.equal((await call(recruiter, "/locations/find")).status, 400);
});

test("the update takes the terms out of the texts in which older jobs have them", async () => {
  const older = async (title, text) => {
    const { id } = await newJob({ title });
    await runSql("UPDATE jobs SET external_description = $1 WHERE id = $2", [text, id]);
    return id;
  };
  const whole = await older(
    "Whole",
    "Join our team.\n\nWe pay well.\n\nTax Terms: W2\nPayment Terms: Net 30\nExpenses Paid: Yes\nSpoken Languages: English\nRequired Documents: Resume, KYC\nClient Job ID: OLD-1\nClient Contact: Someone",
  );
  const same = await older("Same number", "Expenses Paid: No\nClient Job ID: old-1");
  const plain = await older("Plain", "Work with us: every day.");
  await runSql("DELETE FROM schema_migrations WHERE id = '0034-job-terms'");
  await restart();

  const job = await read(whole);
  assert.equal(job.external_description, "Join our team.\n\nWe pay well.");
  assert.deepEqual(
    [job.tax_terms, job.payment_terms, job.expenses_paid, job.spoken_languages, job.documents_required],
    ["W2", "Net 30", true, "English", ["Resume", "KYC"]],
  );
  assert.equal(job.client_job_id, "OLD-1");
  // Two of the same were possible before. The newer one says that it is the second.
  assert.deepEqual([(await read(same)).client_job_id, (await read(same)).external_description], ["old-1 (2)", null]);
  assert.equal((await read(plain)).external_description, "Work with us: every day.");
  assert.equal(job.salary_period, "month");
});
