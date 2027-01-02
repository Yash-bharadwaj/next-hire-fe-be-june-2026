import { Op } from "sequelize";
import { type Viewer } from "../access/viewer";
import { BusinessPartner, Interview, Job, Placement, Recruiter, Submission } from "../models";
import { CLOSED_SUBMISSION_STATUSES } from "../models/Submission";
import { interviewScope, jobStaffScope, placementScope } from "../utils/jobPermissions";
import { dayIn } from "../utils/timeZone";
import { addAmount, HIRED_PLACEMENTS, type Amounts } from "./revenue";

const DAYS = { week: 7, month: 30, quarter: 91, year: 365 };
export const REPORT_PERIODS = Object.keys(DAYS) as (keyof typeof DAYS)[];
/** One that ends today, or the days that the person chose. */
export type ReportPeriod = keyof typeof DAYS | { from: string; to: string };

/** What the numbers can be narrowed to. All of it belongs to a job. */
export interface ReportFilters {
  /** The ID of a business partner, or the name of a client that isn't one. */
  client?: string;
  recruiter?: string;
  job_type?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Days are counted as "2026-12-26" where the person is, so each date falls on the day they know. */
const addDays = (day: string, count: number) => new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
export const daysFrom = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
const addMonths = (day: string, count: number) => {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + count, 1)).toISOString().slice(0, 10);
};

/** More bars than this can't be told apart. */
const MOST_BARS = 31;

/** The days of a report, those of the period before it, and what one bar of its charts stands for. */
const rangeOf = (period: ReportPeriod, today: string) => {
  if (period === "year") {
    const from = addMonths(today, -11);
    return { from, to: today, before: addMonths(from, -12), step: "month" as const };
  }
  const { from, to } = typeof period === "object" ? period : { from: addDays(today, 1 - DAYS[period]), to: today };
  const days = daysFrom(from, to);
  const step = days <= MOST_BARS ? "day" : days <= MOST_BARS * 7 ? "week" : "month";
  return { from, to, before: addDays(from, -days), step } as const;
};

/** The first day of each bar in the charts. */
const barsOf = ({ from, to, step }: ReturnType<typeof rangeOf>): string[] => {
  const bars = [from];
  const next = (day: string) => (step === "month" ? addMonths(day, 1) : addDays(day, step === "week" ? 7 : 1));
  for (let day = next(from); day <= to; day = next(day)) bars.push(day);
  return bars;
};

const average = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const present = (values: (number | string | null | undefined)[]) =>
  values.filter((value) => value !== null && value !== undefined && Number(value) > 0).map(Number);
const share = (part: number, all: number) => (all ? (part / all) * 100 : null);

/** What clients and industries are compared by. */
/** How applications ended, or that they are still open. */
const outcomesOf = (applied: Submission[]) => {
  const count = (status: Submission["status"]) => applied.filter((one) => one.status === status).length;
  return {
    in_progress: applied.filter(({ status }) => !CLOSED_SUBMISSION_STATUSES.includes(status)).length,
    hired: count("hired"),
    rejected: count("rejected"),
    withdrawn: count("withdrawn"),
  };
};

const emptyRow = () => ({ active_jobs: 0, applications: 0, placements: 0, revenue: {} as Amounts });
type Row = ReturnType<typeof emptyRow>;

const NO_INDUSTRY = "Not Set";

/** What a job says about where its numbers belong. */
const JOB_FIELDS = [
  "id",
  "company_name",
  "business_partner_id",
  "job_type",
  "assigned_to",
  "created_by",
  "status",
  "created_at",
];

/** All the work that this person covers since a moment, with the job that each piece belongs to. */
const loadWork = async (viewer: Viewer, since: Date) => {
  const inTime = { [Op.gte]: since };
  const job = { model: Job, as: "job", attributes: JOB_FIELDS };
  const [jobs, submissions, interviews, placements] = await Promise.all([
    Job.findAll({ where: jobStaffScope(viewer), attributes: JOB_FIELDS }),
    Submission.findAll({
      where: { submitted_at: inTime },
      attributes: ["id", "job_id", "status", "submitted_at", "reviewed_at"],
      include: [{ ...job, where: jobStaffScope(viewer) }],
    }),
    Interview.findAll({
      where: { [Op.and]: [interviewScope(viewer), { status: { [Op.ne]: "cancelled" }, scheduled_at: inTime }] },
      attributes: ["id", "submission_id", "scheduled_at"],
      include: [{ model: Submission, as: "submission", attributes: ["id"], include: [job] }],
    }),
    // All of them, to know which clients came back.
    Placement.findAll({
      where: { ...placementScope(viewer), status: { [Op.in]: HIRED_PLACEMENTS } },
      attributes: [
        "id",
        "job_id",
        "submission_id",
        "recruiter_id",
        "salary",
        "salary_currency",
        "commission_amount",
        "commission_percentage",
        "created_at",
      ],
      include: [job],
    }),
  ]);
  return { jobs, submissions, interviews, placements };
};

/** Tells which client a job is for. Some only have its name, because they came from an email or a file. */
const readClients = async (jobs: Job[]) => {
  const sameName = (name: string) => name.trim().toLowerCase();
  const partners = await BusinessPartner.findAll({
    where: { id: [...new Set(jobs.flatMap(({ business_partner_id }) => business_partner_id ?? []))] },
    attributes: ["id", "name", "industry"],
  });
  const known = new Map(
    partners.flatMap((partner) => [
      [partner.id, partner],
      [sameName(partner.name), partner],
    ]),
  );
  return ({ business_partner_id, company_name }: Job) => {
    const partner = known.get(business_partner_id ?? "") ?? known.get(sameName(company_name));
    return {
      key: partner?.id ?? sameName(company_name),
      id: partner?.id ?? null,
      name: partner?.name ?? company_name.trim(),
      industry: partner?.industry?.trim() || NO_INDUSTRY,
    };
  };
};

const recruiterOf = (job: Job) => job.assigned_to ?? job.created_by;

/** What the numbers can be narrowed to, by what is in them. */
const choicesFrom = async (
  { jobs, placements }: Pick<Awaited<ReturnType<typeof loadWork>>, "jobs" | "placements">,
  clientOf: Awaited<ReturnType<typeof readClients>>,
) => {
  const placed = placements.flatMap(({ job }) => job ?? []);
  const every = [...jobs, ...placed];
  const recruiters = await Recruiter.findAll({
    where: { user_id: [...new Set([...jobs.map(recruiterOf), ...placements.map((one) => one.recruiter_id)])] },
    attributes: ["user_id", "first_name", "last_name"],
  });
  const sorted = (choices: [string, string][]) =>
    [...new Map(choices)]
      .map(([value, label]) => ({ value, label }))
      .sort((one, other) => one.label.localeCompare(other.label));
  return {
    clients: sorted(every.map(clientOf).map(({ key, name }) => [key, name])),
    recruiters: sorted(recruiters.map((one) => [one.user_id, [one.first_name, one.last_name].join(" ").trim()])),
    job_types: [...new Set(every.map(({ job_type }) => job_type))],
  };
};

/** The numbers of the jobs and placements this person covers, with those of the period before to compare. */
export const buildReport = async (
  viewer: Viewer,
  period: ReportPeriod,
  { client, recruiter, job_type }: ReportFilters = {},
  timeZone = "UTC",
) => {
  const range = rangeOf(period, dayIn(new Date(), timeZone));
  const { from, to, before, step } = range;
  const bars = barsOf(range);
  // A day more, because days start at another moment in each time zone. The rest is sorted by day below.
  const [work, person] = await Promise.all([
    loadWork(viewer, new Date(Date.parse(before) - DAY_MS)),
    Recruiter.findOne({ where: { user_id: viewer.userId }, attributes: ["id", "monthly_goals"] }),
  ]);
  const clientOf = await readClients([...work.jobs, ...work.placements.flatMap(({ job }) => job ?? [])]);

  /** Whether something counts: by its job, and by who works on that or made the placement. */
  const isMeant = (job: Job | null | undefined, by = job && recruiterOf(job)) =>
    (!client || (!!job && clientOf(job).key === client)) &&
    (!job_type || job?.job_type === job_type) &&
    (!recruiter || by === recruiter);
  const jobs = work.jobs.filter((job) => isMeant(job));
  const submissions = work.submissions.filter(({ job }) => isMeant(job));
  const interviews = work.interviews.filter(({ submission }) => isMeant(submission?.job));
  const placements = work.placements.filter(({ job, recruiter_id }) => isMeant(job, recruiter_id));

  const isNow = (date: Date) => {
    const day = dayIn(date, timeZone);
    return day >= from && day <= to;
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
      /** Where the applications that came in stand today. */
      outcomes: outcomesOf(applied),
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
  // Without a placement for this client, amounts are still shown in the money of the others.
  (placements.length ? placements : work.placements).forEach(({ salary_currency }) =>
    uses.set(salary_currency, (uses.get(salary_currency) ?? 0) + 1),
  );
  const currencies = [...uses].sort(([, a], [, b]) => b - a).map(([currency]) => currency);

  const series = bars.map((day) => ({
    day,
    applications: 0,
    rejected: 0,
    withdrawn: 0,
    interviews: 0,
    placements: 0,
    revenue: {} as Amounts,
  }));
  submissions.forEach(({ submitted_at, status }) => {
    if (!isNow(submitted_at)) return;
    const bar = series[barOf(submitted_at)];
    bar.applications++;
    if (status === "rejected" || status === "withdrawn") bar[status]++;
  });
  interviews.forEach(({ scheduled_at }) => isNow(scheduled_at) && series[barOf(scheduled_at)].interviews++);
  placedNow.forEach(({ created_at, salary_currency, commission_amount }) => {
    const bar = series[barOf(created_at)];
    bar.placements++;
    addAmount(bar.revenue, salary_currency, Number(commission_amount) || 0);
  });

  const clients = new Map<string, Row & { id: string | null; name: string; industry: string; hires: number }>();
  const rowOf = (job: Job) => {
    const { key, ...about } = clientOf(job);
    const row = clients.get(key) ?? { ...emptyRow(), ...about, hires: 0 };
    clients.set(key, row);
    return row;
  };
  jobs.filter(({ status }) => status === "active").forEach((job) => rowOf(job).active_jobs++);
  submissions.filter(({ submitted_at }) => isNow(submitted_at)).forEach(({ job }) => rowOf(job!).applications++);
  placements.forEach(({ job, created_at, salary_currency, commission_amount }) => {
    if (!job) return;
    const row = rowOf(job);
    row.hires++;
    if (!isNow(created_at)) return;
    row.placements++;
    addAmount(row.revenue, salary_currency, Number(commission_amount) || 0);
  });

  const industries = new Map<string, Row & { name: string; clients: number }>();
  clients.forEach(({ industry, active_jobs, applications, placements: hired, revenue }) => {
    const row = industries.get(industry) ?? { ...emptyRow(), name: industry, clients: 0 };
    row.clients++;
    row.active_jobs += active_jobs;
    row.applications += applications;
    row.placements += hired;
    Object.entries(revenue).forEach(([currency, amount]) => addAmount(row.revenue, currency, amount));
    industries.set(industry, row);
  });

  const byWork = (a: Row, b: Row) =>
    b.placements - a.placements || b.applications - a.applications || b.active_jobs - a.active_jobs;
  const everyClient = [...clients.values()];
  const served = everyClient.filter(({ hires }) => hires > 0);

  return {
    from,
    to,
    step,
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
    goals: person?.monthly_goals ?? {},
    /** What it can be narrowed to, whatever it is narrowed to now. */
    choices: await choicesFrom(work, clientOf),
  };
};
