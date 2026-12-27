import assert from "node:assert/strict";
import { test } from "node:test";
import { startServer } from "./helpers.mjs";

const { call, get, recruiter: owner } = await startServer();
const put = (json) => ({ method: "PUT", json });
const daysFromNow = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

const JOB = { title: "Welder", description: "Text", company_name: "Acme", location: "Pune", job_type: "contract" };
const job = await get(owner, "/recruiter/jobs", { json: { ...JOB, status: "active" } });
const jobPath = `/recruiter/jobs/${job.id}`;
const newCandidate = (more) => ({ first_name: "Asha", last_name: "Rao", email: "asha@example.com", ...more });
const { candidate } = await get(owner, "/candidate-search", { json: newCandidate() });
const candidatePath = `/candidate-search/${candidate.id}`;

/** Refused, in words that name the field. */
const assertRefused = async (path, options, words) => {
  const { status, body } = await call(owner, path, options);
  assert.equal(status, 400, `${path} ${JSON.stringify(options.json)}: ${status} ${body.message}`);
  assert.match(body.message, words);
};

test("what can't be true is refused when a job is new and when it changes", async () => {
  for (const [fields, words] of [
    [{ title: "   " }, /title is required/i],
    [{ location: "x".repeat(300) }, /location can have up to 255/i],
    [{ salary_min: 90_000, salary_max: 50_000 }, /maximum salary is below/i],
    [{ bill_rate_min: 90, bill_rate_max: 50 }, /maximum bill rate is below/i],
    [{ experience_min: 9, experience_max: 5 }, /maximum experience is below/i],
    [{ salary_min: 1e12 }, /salary min is too large/i],
    [{ salary_currency: "ZZZ" }, /isn't a currency/i],
    [{ positions_available: 10_000_000_000 }, /positions available is too large/i],
    [{ application_deadline: "someday" }, /application deadline isn't a date/i],
    [{ application_deadline: daysFromNow(-3) }, /has to be today or later/i],
    [{ client_contact_id: "00000000-0000-4000-8000-000000000000" }, /doesn't work for the chosen client/i],
  ]) {
    await assertRefused("/recruiter/jobs", { json: { ...JOB, status: "active", ...fields } }, words);
    await assertRefused(jobPath, put(fields), words);
  }
});

test("one half of a pair is held against the half that is stored", async () => {
  await get(owner, jobPath, put({ salary_min: 50_000, salary_max: 90_000 }));
  await assertRefused(jobPath, put({ salary_min: 95_000 }), /maximum salary is below/i);
  await assertRefused(jobPath, put({ salary_max: 40_000 }), /maximum salary is below/i);
  await get(owner, jobPath, put({ salary_min: 60_000 }));
});

test("skills are kept once each, and only what is a skill", async () => {
  const given = [" React ", "react", "", null, 5, "Node.js"];
  const { required_skills } = await get(owner, jobPath, put({ required_skills: given }));
  assert.deepEqual(required_skills, ["React", "Node.js"]);
});

test("a skill is primary or secondary, never both", async () => {
  const given = { required_skills: ["HTML", "CSS"], preferred_skills: ["html", "Figma"] };
  const job = await get(owner, "/recruiter/jobs", { json: { ...JOB, ...given } });
  assert.deepEqual([job.required_skills, job.preferred_skills], [["HTML", "CSS"], ["Figma"]]);
  // Also when only the primary ones are sent.
  const later = await get(owner, `/recruiter/jobs/${job.id}`, put({ required_skills: ["Figma"] }));
  assert.deepEqual([later.required_skills, later.preferred_skills], [["Figma"], []]);
});

test("the contact of a job works for its client, and goes with the client", async () => {
  const newClient = async (name) => (await get(owner, "/business-partners", { json: { name } })).businessPartner;
  const [acme, globex] = [await newClient("Acme"), await newClient("Globex")];
  const { contact } = await get(owner, `/business-partners/${acme.id}/contacts`, { json: { name: "Bo Lind" } });
  const contactId = contact.id;

  await get(owner, jobPath, put({ business_partner_id: acme.id, client_contact_id: contactId }));
  await assertRefused(jobPath, put({ business_partner_id: globex.id, client_contact_id: contactId }), /doesn't work/i);
  const moved = await get(owner, jobPath, put({ business_partner_id: globex.id }));
  assert.equal(moved.company_name, "Globex");
  assert.equal(moved.client_contact_id, null);
});

test("a candidate keeps a name, a number to call and an amount that can be meant", async () => {
  for (const [fields, words] of [
    [{ phone: "call me" }, /phone isn't a phone number|valid phone/i],
    [{ expected_salary: 1e12 }, /expected salary is too large/i],
    [{ salary_currency: "ZZZ" }, /isn't a currency|three letters/i],
    [{ first_name: " " }, /first name is required/i],
  ]) {
    const isNew = { json: newCandidate({ email: "new@example.com", ...fields }) };
    await assertRefused("/candidate-search", isNew, words);
    await assertRefused(candidatePath, put(fields), words);
  }
  await get(owner, candidatePath, put({ phone: "+91 98450 12345", salary_currency: "inr" }));
});

test("% and _ in a search are signs like any other", { skip: !process.env.TEST_POSTGRES_URL }, async () => {
  await get(owner, "/candidate-search", { json: newCandidate({ email: "half@example.com", last_name: "100%" }) });
  const { candidates } = await get(owner, "/candidate-search/search?search=%25");
  assert.deepEqual(
    candidates.map(({ last_name }) => last_name),
    ["100%"],
  );
});
