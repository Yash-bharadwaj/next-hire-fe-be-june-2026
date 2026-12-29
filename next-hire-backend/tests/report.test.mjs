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

test("the report can be narrowed to a client, a recruiter, a kind of job and any days", async () => {
  const boss = await newAccount("recruiter");
  const report = async (query) => (await get(boss.token, `/dashboard/report?${query}`)).report;
  const { businessPartner: harbor } = await get(boss.token, "/business-partners", {
    json: { name: "Harbor Lines", is_client: true, country: "India", industry: "Logistics" },
  });
  const addJob = async (title, company_name, more = {}) =>
    get(boss.token, "/recruiter/jobs", {
      json: {
        title,
        company_name,
        description: "Text",
        location: "Pune",
        job_type: "full_time",
        status: "active",
        ...more,
      },
    });
  const apply = async (job, name) => {
    const { candidate } = await get(boss.token, "/candidate-search", {
      json: { email: `${name}@narrow.example.com`, first_name: name, last_name: "Tester" },
    });
    const { added } = await get(boss.token, `/recruiter/jobs/${job.id}/source-candidates`, {
      json: { candidate_ids: [candidate.id] },
    });
    return added[0].id;
  };
  const linked = await addJob("Captain", "Harbor Lines", { business_partner_id: harbor.id });
  // The same client, from an email: only its name is known, and not written in quite the same way.
  const named = await addJob("Sailor", " harbor lines", { job_type: "contract" });
  const other = await addJob("Baker", "Crumbs");
  await apply(linked, "uma");
  const second = await apply(named, "vic");
  const third = await apply(other, "wim");

  const whole = await report("period=month");
  assert.deepEqual(
    whole.clients.map(({ name, id, applications }) => [name, id, applications]),
    [
      ["Harbor Lines", harbor.id, 2],
      ["Crumbs", null, 1],
    ],
  );
  assert.deepEqual(whole.choices.clients, [
    { value: "crumbs", label: "Crumbs" },
    { value: harbor.id, label: "Harbor Lines" },
  ]);
  assert.deepEqual(whole.choices.job_types.toSorted(), ["contract", "full_time"]);
  assert.deepEqual(
    whole.choices.recruiters.map(({ value }) => value),
    [boss.user.id],
  );

  for (const [query, applications, activeJobs] of [
    [`client=${harbor.id}`, 2, 2],
    ["client=crumbs", 1, 1],
    [`client=${harbor.id}&job_type=contract`, 1, 1],
    [`recruiter=${boss.user.id}`, 3, 3],
    [`recruiter=${harbor.id}`, 0, 0],
    ["client=nobody", 0, 0],
  ]) {
    const narrowed = await report(`period=month&${query}`);
    assert.equal(narrowed.totals.applications, applications, query);
    assert.equal(sum(narrowed.series, "applications"), applications, query);
    assert.equal(sum(narrowed.clients, "active_jobs"), activeJobs, query);
    assert.deepEqual(narrowed.choices, whole.choices, "the choices stay, whatever is chosen");
  }

  // Days of their own. The one from June is counted there, and nowhere else.
  await runSql("UPDATE submissions SET submitted_at = ? WHERE id = ?", ["2026-06-10 12:00:00.000 +00:00", second]);
  await runSql("UPDATE submissions SET submitted_at = ? WHERE id = ?", ["2026-05-30 12:00:00.000 +00:00", third]);
  const custom = (from, to, more = "") => report(`period=custom&from=${from}&to=${to}${more}`);
  const june = await custom("2026-06-01", "2026-06-30");
  assert.deepEqual([june.from, june.to, june.step, june.series.length], ["2026-06-01", "2026-06-30", "day", 30]);
  assert.deepEqual([june.totals.applications, june.previous.applications], [1, 1]);
  assert.equal(june.series[9].applications, 1);
  assert.equal((await custom("2026-06-01", "2026-06-30", "&client=crumbs")).totals.applications, 0);
  for (const [from, to, step, first, last, count] of [
    ["2026-06-10", "2026-06-10", "day", "2026-06-10", "2026-06-10", 1],
    ["2026-05-01", "2026-07-05", "week", "2026-05-01", "2026-07-03", 10],
    ["2026-01-15", "2026-12-20", "month", "2026-01-15", "2026-12-01", 12],
    ["2025-11-30", "2027-02-01", "month", "2025-11-30", "2027-02-01", 16],
  ]) {
    const { series, step: given } = await custom(from, to);
    assert.deepEqual([given, series[0].day, series.at(-1).day, series.length], [step, first, last, count], from);
  }

  for (const [query, message] of [
    ["period=custom", /Choose the first and the last day/],
    ["period=custom&from=2026-06-01", /Choose the first and the last day/],
    ["period=custom&from=2026-02-30&to=2026-03-01", /Choose the first and the last day/],
    ["period=custom&from=2026-06-02&to=2026-06-01", /can't be before/],
    ["period=custom&from=2016-06-02&to=2026-06-01", /up to five years/],
  ]) {
    const { status, body } = await call(boss.token, `/dashboard/report?${query}`);
    assert.equal(status, 400, query);
    assert.match(JSON.stringify(body), message, query);
  }
});

test("a report and its choices never show the work of others", async () => {
  const [{ token: ann, user }, { token: bob }] = [await newAccount("recruiter"), await newAccount("recruiter")];
  const json = { description: "Text", company_name: "Quiet Co", location: "Pune", job_type: "contract" };
  await get(ann, "/recruiter/jobs", { json: { ...json, title: "Only Ann's", status: "active" } });
  const { report: hers } = await get(ann, "/dashboard/report");
  assert.deepEqual(
    hers.choices.clients.map(({ label }) => label),
    ["Quiet Co"],
  );
  const { report: his } = await get(bob, `/dashboard/report?recruiter=${user.id}&client=quiet%20co`);
  assert.deepEqual([his.choices.clients, his.choices.recruiters, his.client_totals.active], [[], [], 0]);
});
