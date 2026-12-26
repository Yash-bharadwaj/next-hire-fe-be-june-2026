import { Op } from "sequelize";
import { coveredBy, type Viewer } from "../access/viewer";
import { BusinessPartner, Interview, Job, Placement, Recruiter, Submission } from "../models";
import { interviewScope, jobStaffScope } from "../utils/jobPermissions";
import { dayIn } from "../utils/timeZone";

/** Placements that happened. An offer that isn't accepted yet is on hold, and one that ended early is no success. */
export const HIRED_PLACEMENTS = ["active", "completed"];

export const REPORT_PERIODS = ["week", "month", "quarter", "year"] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS: Record<ReportPeriod, number> = { week: 7, month: 30, quarter: 91, year: 365 };

/** Days are counted as "2026-12-26" where the person is, so each date falls on the day they know. */
const addDays = (day: string, count: number) => new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);

/** The first day of each bar in the charts: a day, a week or a month. */
const barsOf = (period: ReportPeriod, today: string): string[] => {
  if (period === "year") {
    const [year, month] = today.split("-").map(Number);
    return Array.from({ length: 12 }, (_, back) =>
      new Date(Date.UTC(year, month - 12 + back, 1)).toISOString().slice(0, 10),
    );
  }
  const step = period === "quarter" ? 7 : 1;
  const first = addDays(today, 1 - DAYS[period]);
  return Array.from({ length: DAYS[period] / step }, (_, bar) => addDays(first, bar * step));
};

type Amounts = Record<string, number>;
const add = (amounts: Amounts, currency: string, amount: number) => {
  amounts[currency] = (amounts[currency] ?? 0) + amount;
};
const average = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const present = (values: (number | string | null | undefined)[]) =>
  values.filter((value) => value !== null && value !== undefined && Number(value) > 0).map(Number);
const share = (part: number, all: number) => (all ? (part / all) * 100 : null);

/** What clients and industries are compared by. */
const emptyRow = () => ({ active_jobs: 0, applications: 0, placements: 0, revenue: {} as Amounts });
type Row = ReturnType<typeof emptyRow>;

const NO_INDUSTRY = "Not Set";

/** The numbers of the jobs and placements this person covers, with those of the period before to compare. */
export const buildReport = async (viewer: Viewer, period: ReportPeriod, timeZone = "UTC") => {
  const today = dayIn(new Date(), timeZone);
  const bars = barsOf(period, today);
  const from = bars[0];
  const before = period === "year" ? `${Number(from.slice(0, 4)) - 1}${from.slice(4)}` : addDays(from, -DAYS[period]);
  // A day more, because days start at another moment in each time zone. The rest is sorted by day below.
  const since = { [Op.gte]: new Date(Date.parse(before) - DAY_MS) };

  const [jobs, submissions, interviews, placements, recruiter] = await Promise.all([
    Job.findAll({
      where: jobStaffScope(viewer),
      attributes: ["id", "company_name", "business_partner_id", "status", "created_at"],
    }),
    Submission.findAll({
      where: { submitted_at: since },
      attributes: ["id", "job_id", "status", "submitted_at", "reviewed_at"],
      include: [{ model: Job, as: "job", attributes: [], where: jobStaffScope(viewer) }],
    }),
    Interview.findAll({
      where: { [Op.and]: [interviewScope(viewer), { status: { [Op.ne]: "cancelled" }, scheduled_at: since }] },
      attributes: ["id", "submission_id", "scheduled_at"],
      include: [
        { model: Submission, as: "submission", attributes: [], include: [{ model: Job, as: "job", attributes: [] }] },
      ],
    }),
    // All of them, to know which clients came back.
    Placement.findAll({
      where: { ...coveredBy(viewer, "recruiter_id"), status: { [Op.in]: HIRED_PLACEMENTS } },
      attributes: [
        "id",
        "job_id",
        "submission_id",
        "salary",
        "salary_currency",
        "commission_amount",
        "commission_percentage",
        "created_at",
      ],
      include: [
        { model: Job, as: "job", attributes: ["id", "company_name", "business_partner_id", "status", "created_at"] },
      ],
    }),
    Recruiter.findOne({ where: { user_id: viewer.userId }, attributes: ["id", "monthly_goals"] }),
  ]);

  const partnerIds = [...jobs, ...placements.map(({ job }) => job)].flatMap((job) => job?.business_partner_id ?? []);
  const partners = new Map(
    (
      await BusinessPartner.findAll({
        where: { id: [...new Set(partnerIds)] },
        attributes: ["id", "name", "industry"],
      })
    ).map((partner) => [partner.id, partner]),
  );

  const isNow = (date: Date) => {
    const day = dayIn(date, timeZone);
    return day >= from && day <= today;
  };
  const isBefore = (date: Date) => {
    const day = dayIn(date, timeZone);
    return day >= before && day < from;
  };
  const barOf = (date: Date) => {
    const day = dayIn(date, timeZone);
    return bars.reduce((found, bar, index) => (bar <= day ? index : found), 0);
  };

  /** The totals of one period. */
  const totalsOf = (isIn: (date: Date) => boolean) => {
    const applied = submissions.filter(({ submitted_at }) => isIn(submitted_at));
    const placed = placements.filter(({ created_at }) => isIn(created_at));
    const interviewed = new Set(interviews.map(({ submission_id }) => submission_id));
    const answerHours = applied.flatMap(({ submitted_at, reviewed_at }) =>
      reviewed_at ? (reviewed_at.getTime() - submitted_at.getTime()) / 3_600_000 : [],
    );
    return {
      applications: applied.length,
      interviews: interviews.filter(({ scheduled_at }) => isIn(scheduled_at)).length,
      placements: placed.length,
      /** Of the applications that came in, how many got an interview or a job. */
      interview_rate: share(applied.filter(({ id }) => interviewed.has(id)).length, applied.length),
      placement_rate: share(applied.filter(({ status }) => status === "hired").length, applied.length),
      days_to_fill: average(
        placed.flatMap(({ created_at, job }) =>
          job?.created_at ? Math.max(0, (created_at.getTime() - job.created_at.getTime()) / DAY_MS) : [],
        ),
      ),
      response_hours: average(answerHours),
    };
  };

  /** Money is never added up across currencies. */
  const moneyOf = (isIn: (date: Date) => boolean, currency: string) => {
    const placed = placements.filter((one) => isIn(one.created_at) && one.salary_currency === currency);
    const commissions = present(placed.map(({ commission_amount }) => commission_amount));
    return {
      placements: placed.length,
      revenue: commissions.reduce((sum, amount) => sum + amount, 0),
      without_commission: placed.length - commissions.length,
      average_commission: average(commissions),
      average_margin: average(present(placed.map(({ commission_percentage }) => commission_percentage))),
      average_salary: average(present(placed.map(({ salary }) => salary))),
    };
  };

  const placedNow = placements.filter(({ created_at }) => isNow(created_at));
  const uses = new Map<string, number>();
  placements.forEach(({ salary_currency }) => uses.set(salary_currency, (uses.get(salary_currency) ?? 0) + 1));
  const currencies = [...uses].sort(([, a], [, b]) => b - a).map(([currency]) => currency);

  const series = bars.map((day) => ({ day, applications: 0, interviews: 0, placements: 0, revenue: {} as Amounts }));
  submissions.forEach(({ submitted_at }) => isNow(submitted_at) && series[barOf(submitted_at)].applications++);
  interviews.forEach(({ scheduled_at }) => isNow(scheduled_at) && series[barOf(scheduled_at)].interviews++);
  placedNow.forEach(({ created_at, salary_currency, commission_amount }) => {
    const bar = series[barOf(created_at)];
    bar.placements++;
    add(bar.revenue, salary_currency, Number(commission_amount) || 0);
  });

  const clients = new Map<string, Row & { id: string | null; name: string; industry: string; hires: number }>();
  const clientOf = (job?: Job | null) => {
    if (!job) return undefined;
    const partner = job.business_partner_id ? partners.get(job.business_partner_id) : undefined;
    const name = partner?.name ?? job.company_name;
    const key = partner?.id ?? name.trim().toLowerCase();
    if (!clients.has(key)) {
      const industry = partner?.industry?.trim() || NO_INDUSTRY;
      clients.set(key, { ...emptyRow(), id: partner?.id ?? null, name, industry, hires: 0 });
    }
    return clients.get(key)!;
  };
  const jobsById = new Map(jobs.map((job) => [job.id, job]));
  jobs.filter(({ status }) => status === "active").forEach((job) => clientOf(job)!.active_jobs++);
  submissions
    .filter(({ submitted_at }) => isNow(submitted_at))
    .forEach(({ job_id }) => clientOf(jobsById.get(job_id))!.applications++);
  placements.forEach(({ job, created_at, salary_currency, commission_amount }) => {
    const client = clientOf(job);
    if (!client) return;
    client.hires++;
    if (!isNow(created_at)) return;
    client.placements++;
    add(client.revenue, salary_currency, Number(commission_amount) || 0);
  });

  const industries = new Map<string, Row & { name: string; clients: number }>();
  clients.forEach(({ industry, active_jobs, applications, placements: hired, revenue }) => {
    const row = industries.get(industry) ?? { ...emptyRow(), name: industry, clients: 0 };
    row.clients++;
    row.active_jobs += active_jobs;
    row.applications += applications;
    row.placements += hired;
    Object.entries(revenue).forEach(([currency, amount]) => add(row.revenue, currency, amount));
    industries.set(industry, row);
  });

  const byWork = (a: Row, b: Row) =>
    b.placements - a.placements || b.applications - a.applications || b.active_jobs - a.active_jobs;
  const everyClient = [...clients.values()];
  const served = everyClient.filter(({ hires }) => hires > 0);

  return {
    period,
    from,
    to: today,
    totals: totalsOf(isNow),
    previous: totalsOf(isBefore),
    currencies,
    money: Object.fromEntries(
      currencies.map((currency) => [
        currency,
        { ...moneyOf(isNow, currency), previous_revenue: moneyOf(isBefore, currency).revenue },
      ]),
    ),
    series,
    clients: everyClient
      .filter((client) => client.active_jobs || client.applications || client.placements)
      .sort(byWork)
      .map(({ hires: _hires, ...client }) => client),
    client_totals: {
      active: everyClient.filter(({ active_jobs }) => active_jobs > 0).length,
      hired: served.length,
      came_back: served.filter(({ hires }) => hires > 1).length,
    },
    industries: [...industries.values()]
      .filter((row) => row.active_jobs || row.applications || row.placements)
      .sort(byWork),
    /** Set by the person for a month. */
    goals: recruiter?.monthly_goals ?? {},
  };
};
