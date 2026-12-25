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
