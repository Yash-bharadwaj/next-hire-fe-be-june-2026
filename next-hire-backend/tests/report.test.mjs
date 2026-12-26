import assert from "node:assert/strict";
import { test } from "node:test";
import { startServer } from "./helpers.mjs";

const { call, get, newAccount, runSql } = await startServer();
const { token: recruiter } = await newAccount("recruiter");

const report = async (query = "period=month") => (await get(recruiter, `/dashboard/report?${query}`)).report;
const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);

test("an empty account has a report without numbers", async () => {
  const empty = await report();
  assert.equal(empty.series.length, 30);
  assert.deepEqual([empty.totals.applications, empty.totals.placement_rate, empty.currencies], [0, null, []]);
  assert.equal((await call(recruiter, "/dashboard/report?period=century")).status, 400);
});

test("a dashboard without revenue names the currency of the last hire", async () => {
  const { overview } = await get(recruiter, "/dashboard/stats");
  assert.equal(overview.revenueCurrency, "USD");
});

test("the report counts applications, hires and money, each currency for itself", async () => {
  const partner = (
    await get(recruiter, "/business-partners", {
      json: { name: "Harbor", is_client: true, country: "India", industry: "Logistics" },
    })
  ).businessPartner;
  const hire = async (salary_currency, commission_amount, email, business_partner_id) => {
    const job = await get(recruiter, "/recruiter/jobs", {
      json: {
        title: `Job ${email}`,
        description: "Text",
        company_name: business_partner_id ? "Harbor" : "Acme",
        business_partner_id,
        location: "Pune",
        job_type: "full_time",
        status: "active",
        salary_min: 100,
        salary_currency,
      },
    });
    const { candidate } = await get(recruiter, "/candidate-search", {
      json: { email: `${email}@example.com`, first_name: email, last_name: "Tester" },
    });
    const { added } = await get(recruiter, `/recruiter/jobs/${job.id}/source-candidates`, {
      json: { candidate_ids: [candidate.id] },
    });
    await get(recruiter, `/recruiter/submissions/${added[0].id}/status`, { method: "PUT", json: { status: "hired" } });
    const { placements } = await get(recruiter, "/placements?limit=100");
    const { id } = placements.find(({ submission_id }) => submission_id === added[0].id);
    if (commission_amount) await get(recruiter, `/placements/${id}`, { method: "PUT", json: { commission_amount } });
    return id;
  };
  await hire("INR", 90000, "ann", partner.id);
  await hire("INR", undefined, "bob", partner.id);
  const old = await hire("USD", 500, "cid");

  const now = await report("period=month&time_zone=Asia/Kolkata");
  assert.deepEqual([now.totals.applications, now.totals.placements, now.totals.placement_rate], [3, 3, 100]);
  assert.deepEqual(now.currencies, ["INR", "USD"]);
  assert.deepEqual([now.money.INR.revenue, now.money.INR.without_commission, now.money.USD.revenue], [90000, 1, 500]);
  assert.deepEqual([sum(now.series, "applications"), sum(now.series, "placements")], [3, 3]);
  assert.deepEqual(now.series.at(-1).revenue, { INR: 90000, USD: 500 });
  const [harbor, acme] = now.clients;
  assert.deepEqual(
    [harbor.name, harbor.placements, harbor.industry, harbor.id],
    ["Harbor", 2, "Logistics", partner.id],
  );
  assert.deepEqual([acme.name, acme.id, acme.industry], ["Acme", null, "Not Set"]);
  assert.deepEqual(now.client_totals, { active: 2, hired: 2, came_back: 1 });
  assert.deepEqual(
    now.industries.map(({ name, clients }) => [name, clients]),
    [
      ["Logistics", 1],
      ["Not Set", 1],
    ],
  );

  // One from 40 days ago belongs to the period before.
  const then = new Date(Date.now() - 40 * 24 * 60 * 60_000).toISOString().replace("T", " ").replace("Z", " +00:00");
  await runSql("UPDATE placements SET created_at = ? WHERE id = ?", [then, old]);
  const later = await report();
  assert.deepEqual([later.totals.placements, later.previous.placements], [2, 1]);
  assert.deepEqual([later.money.USD.revenue, later.money.USD.previous_revenue], [0, 500]);
  for (const [period, bars] of Object.entries({ week: 7, quarter: 13, year: 12 }))
    assert.equal((await report(`period=${period}`)).series.length, bars);
  assert.equal(sum((await report("period=year")).series, "placements"), 3);
});

/** The day it is in a time zone, as "2026-12-27", and the first moment of it. */
const dayIn = (timeZone, moment = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(moment);
const startOfDay = (timeZone) => {
  let moment = Date.now();
  while (dayIn(timeZone, moment - 60_000) === dayIn(timeZone)) moment -= 60_000;
  return moment;
};

test("today is the day it is where the person is", async () => {
  const boss = (await newAccount("recruiter")).token;
  const json = {
    title: "Night shift",
    description: "Text",
    company_name: "Acme",
    location: "Pune",
    job_type: "contract",
  };
  const job = await get(boss, "/recruiter/jobs", { json: { ...json, status: "active" } });
  const plan = async (name, scheduled_at) => {
    const { candidate } = await get(boss, "/candidate-search", {
      json: { email: `${name}@example.com`, first_name: name },
    });
    const { added } = await get(boss, `/recruiter/jobs/${job.id}/source-candidates`, {
      json: { candidate_ids: [candidate.id] },
    });
    await get(boss, "/interviews", { json: { submission_id: added[0].id, scheduled_at, interview_type: "phone" } });
  };
  // The first and the last minute of today in India, and the one after it.
  const start = startOfDay("Asia/Kolkata");
  const DAY = 24 * 60 * 60 * 1000;
  await plan("first", new Date(start + 60_000).toISOString());
  await plan("last", new Date(start + DAY - 60_000).toISOString());
  await plan("tomorrow", new Date(start + DAY + 60_000).toISOString());
  const { overview } = await get(boss, "/dashboard/stats?time_zone=Asia/Kolkata");
  assert.equal(overview.interviewsToday, 2);

  await get(boss, "/recruiter/tasks", { json: { title: "Due today", due_date: dayIn("Pacific/Auckland") } });
  const overdue = async (zone) => (await get(boss, `/dashboard/stats?time_zone=${zone}`)).overview.overdueTasks;
  assert.equal(await overdue("Pacific/Auckland"), 0);
});

test("a percentage works out the commission, which is all that counts as revenue", async () => {
  const { businessPartner: client } = await get(recruiter, "/business-partners", {
    json: { name: "Fjord", is_client: true },
  });
  const job = await get(recruiter, "/recruiter/jobs", {
    json: {
      title: "Welder",
      description: "Text",
      business_partner_id: client.id,
      location: "Oslo",
      job_type: "full_time",
      status: "active",
      salary_min: 1_200_000,
      salary_currency: "INR",
    },
  });
  const hire = async (name, terms) => {
    const { candidate } = await get(recruiter, "/candidate-search", {
      json: { email: `${name}@example.com`, first_name: name },
    });
    const { added } = await get(recruiter, `/recruiter/jobs/${job.id}/source-candidates`, {
      json: { candidate_ids: [candidate.id] },
    });
    await get(recruiter, `/recruiter/submissions/${added[0].id}/status`, { method: "PUT", json: { status: "hired" } });
    const { placements } = await get(recruiter, "/placements?limit=100");
    const { id } = placements.find(({ submission_id }) => submission_id === added[0].id);
    return (await get(recruiter, `/placements/${id}`, { method: "PUT", json: terms })).placement;
  };
  const placed = await hire("dan", { commission_percentage: 8.5 });
  assert.equal(placed.commission_amount, 102_000);
  const raised = await get(recruiter, `/placements/${placed.id}`, { method: "PUT", json: { salary: 1_000_000 } });
  assert.equal(raised.placement.commission_amount, 85_000);
  await hire("eve", {});
  const left = await hire("fay", { commission_percentage: 50 });
  const end = { method: "PATCH", json: { termination_reason: "Left" } };
  await get(recruiter, `/placements/${left.id}/terminate`, end);

  const figures = await get(recruiter, `/business-partners/${client.id}/detail-stats`);
  assert.deepEqual([figures.totalPlacements, figures.revenueGenerated, figures.revenueCurrency], [2, 85_000, "INR"]);
  const { trend, currency } = await get(recruiter, `/business-partners/${client.id}/revenue-trend`);
  assert.deepEqual([trend.length, trend[5].placements, trend[5].revenue, currency], [6, 2, 85_000, "INR"]);
});

test("the numbers beside a job count what was searched for", async () => {
  const { submissions, statusCountsByJob } = await get(recruiter, "/submissions?search=eve");
  assert.equal(submissions.length, 1);
  assert.deepEqual(statusCountsByJob, { [submissions[0].job_id]: { hired: 1 } });
  const both = await get(recruiter, "/submissions?status=hired,rejected&limit=100");
  assert(both.submissions.every(({ status }) => ["hired", "rejected"].includes(status)));
  assert.equal((await call(recruiter, "/submissions?status=hired,nonsense")).status, 400);
});
