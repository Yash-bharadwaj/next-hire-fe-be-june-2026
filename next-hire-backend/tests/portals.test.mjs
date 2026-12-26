import assert from "node:assert/strict";
import { test } from "node:test";
import { startServer } from "./helpers.mjs";

/** What candidates and vendors do for themselves, and what a client and a calendar keep in order. */
const { call, get, runSql, recruiter, candidate, vendor } = await startServer();
const put = (json) => ({ method: "PUT", json });

let count = 0;
const newJob = (more = {}) =>
  get(recruiter, "/recruiter/jobs", {
    json: {
      title: "Fitter",
      description: "Text",
      company_name: "Acme",
      location: "Pune",
      job_type: "contract",
      status: "active",
      ...more,
    },
  });
const newInPool = async () => {
  count += 1;
  const json = { email: `pool${count}@example.com`, first_name: "Pool", last_name: `Number ${count}` };
  return (await get(vendor, "/vendor/candidates", { json })).candidate_id;
};
const apply = (job) => call(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} });
const submit = (job, candidate_id) => call(vendor, `/vendor/jobs/${job.id}/submit`, { json: { candidate_id } });

test("candidates and vendors get in by the same rules", async () => {
  const pooled = await newInPool();
  const late = await newJob();
  await runSql("UPDATE jobs SET application_deadline = '2020-01-01 00:00:00.000 +00:00' WHERE id = ?", [late.id]);
  for (const [job, status, words] of [
    [await newJob({ status: "paused" }), 403, /doesn't take applications/],
    [await newJob({ status: "closed" }), 403, /doesn't take applications/],
    [await newJob({ is_confidential: true }), 404, /not found/],
    [late, 403, /deadline/],
  ]) {
    for (const reply of [await apply(job), await submit(job, pooled)]) {
      assert.equal(reply.status, status, reply.text);
      assert.match(reply.body.message, words);
    }
  }
  assert.match((await submit(await newJob({ vendor_eligible: false }), pooled)).body.message, /vendors/);

  const open = await newJob();
  assert.deepEqual([(await apply(open)).status, (await apply(open)).status], [201, 200]);
  assert.deepEqual([(await submit(open, pooled)).status, (await submit(open, pooled)).status], [201, 409]);
});

test("the last place goes to one, also when several ask at once", async () => {
  const job = await newJob({ max_submissions_allowed: 1 });
  const pooled = await Promise.all([newInPool(), newInPool(), newInPool()]);
  const replies = await Promise.all(pooled.map((id) => submit(job, id)));
  assert.equal(replies.filter(({ status }) => status === 201).length, 1, replies.map(({ text }) => text).join());
  assert.match((await apply(job)).body.message, /all the applications it takes/);
});

test("a career lies in the past and in order", async () => {
  const add = (more) =>
    call(candidate, "/experience", {
      json: { job_title: "Fitter", company_name: "Acme", start_date: "2020-01-01", ...more },
    });
  assert.match((await add({ end_date: "2019-01-01" })).body.message, /before the start/);
  const nextYear = `${new Date().getFullYear() + 1}-06-01`;
  assert.match((await add({ start_date: nextYear })).body.message, /in the future/);
  const { experience } = (await add({ is_current: true, end_date: "2021-01-01" })).body.data;
  assert.equal(experience.end_date ?? null, null);
  assert.equal((await call(candidate, "/candidate/profile", put({ first_name: "  " }))).status, 400);
});

test("an entry in the calendar has real times, the end after the start", async () => {
  const entry = { title: "Call", date: "2030-01-01", start_time: "10:00", end_time: "11:00" };
  const add = (more) => call(recruiter, "/calendar-events", { json: { ...entry, ...more } });
  assert.match((await add({ start_time: "25:99", end_time: "26:00" })).body.message, /isn't a time/);
  assert.match((await add({ end_time: "09:00" })).body.message, /after the start/);
  const { event } = (await add()).body.data;
  assert.equal((await call(recruiter, `/calendar-events/${event.id}`, put({ end_time: "08:00" }))).status, 400);
});

test("a client passes a new name on to its jobs, which stay when it goes", async () => {
  const { businessPartner: client } = await get(recruiter, "/business-partners", { json: { name: "Before" } });
  assert.equal(client.is_client, true);
  const path = `/business-partners/${client.id}`;
  assert.match((await call(recruiter, path, put({ is_client: false }))).body.message, /lead, a client or a vendor/);
  const { contact } = await get(recruiter, `${path}/contacts`, { json: { name: "Bo Lind" } });
  const job = await newJob({ business_partner_id: client.id, client_contact_id: contact.id });

  await get(recruiter, path, put({ name: "After" }));
  const readJob = async () => (await get(recruiter, `/recruiter/jobs/${job.id}`)).job;
  assert.equal((await readJob()).company_name, "After");

  await get(recruiter, path, { method: "DELETE" });
  const { company_name, business_partner_id, client_contact_id } = await readJob();
  assert.deepEqual([company_name, business_partner_id, client_contact_id], ["After", null, null]);
});

test("the team finds whom a vendor put forward, and not the rest of the pool", async () => {
  const [forward, kept] = [await newInPool(), await newInPool()];
  const listed = async (query = "limit=100") =>
    (await get(recruiter, `/candidate-search/search?${query}`)).candidates.map(({ id }) => id);
  const cards = () => get(recruiter, "/candidate-search/stats");
  const before = await cards();
  assert(!(await listed()).includes(forward));

  assert.equal((await submit(await newJob(), forward)).status, 201);
  assert((await listed()).includes(forward));
  assert(!(await listed()).includes(kept));
  assert.equal((await cards()).activeCount, before.activeCount + 1);
  assert.equal((await listed("stage=active&limit=100")).length, before.activeCount + 1);
});
