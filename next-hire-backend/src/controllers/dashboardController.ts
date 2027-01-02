import { Response } from "express";
import { Op } from "sequelize";
import {
  Automation,
  AutomationRun,
  AutomationStep,
  Candidate,
  CandidateSkill,
  Experience,
  Job,
  Notification,
  Submission,
  Interview,
  Placement,
  Task,
} from "../models";
import { type Viewer } from "../access/viewer";
import { sequelize } from "../config/database";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { AuthRequest } from "../middleware/auth";
import { CLOSED_SUBMISSION_STATUSES } from "../models/Submission";
import {
  awaitingReviewScope,
  interviewScope,
  jobStaffScope,
  quietJobScope,
  vendorJobScope,
  placementScope,
  taskScope,
} from "../utils/jobPermissions";
import type { Conditions } from "../types/records";
import { buildReport, type ReportPeriod } from "../services/reportService";
import { asOneAmount, HIRED_PLACEMENTS, revenueOf } from "../services/revenue";
import { lastMonths, startOfDay, todayIn, zoneOf } from "../utils/timeZone";
import { hoursDiffExpr } from "../utils/dateGrouping";

/** The numbers of a period, in days as the person knows them. */
export const getReport = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { period = "month", from, to, client, recruiter, job_type } = req.query as Record<string, string | undefined>;
  const days = (period === "custom" ? { from, to } : period) as ReportPeriod;
  const report = await buildReport(req.user!, days, { client, recruiter, job_type }, zoneOf(req));
  res.json({ success: true, data: { report } });
});

// Get dashboard statistics based on user role
export const getDashboardStats = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;
  const userRole = req.user?.role;

  let stats: object;

  switch (userRole) {
    case "recruiter":
      stats = await getRecruiterStats(req.user!, zoneOf(req));
      break;
    case "candidate":
      stats = await getCandidateStats(userId!);
      break;
    case "vendor":
      stats = await getVendorStats(userId!);
      break;
    default:
      throw createError("Invalid user role", 400);
  }

  res.json({
    success: true,
    data: stats,
  });
});

const DAY_MS = 24 * 60 * 60 * 1000;

// Get recruiter dashboard statistics
// Placements that happened. One that was ended early or cancelled is not a success to count.
const CURRENT_PLACEMENTS = ["active", "completed", "on_hold"];

// A failure here is reported as an error. It used to be swallowed and shown as
// zeros, which hid a broken query behind a believable-looking dashboard.
const getRecruiterStats = async (viewer: Viewer, timeZone?: string) => {
  // Same rule as the Jobs page, so the two always agree.
  const jobScope = jobStaffScope(viewer);
  const theirPlacements = placementScope(viewer);
  const onMyJobs = [{ model: Job, as: "job", attributes: [], where: jobScope }];

  // The same interviews as on the Interviews page.
  const countInterviews = (where: Conditions) =>
    Interview.count({
      where: { [Op.and]: [interviewScope(viewer), where] },
      include: [
        { model: Submission, as: "submission", attributes: [], include: [{ model: Job, as: "job", attributes: [] }] },
      ],
    });

  // Days and months as they are where the person is.
  const now = new Date();
  const today = todayIn(timeZone);
  const tomorrow = new Date(Date.parse(today) + DAY_MS).toISOString().slice(0, 10);
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const [startOfThisMonth, startOfLastMonth] = lastMonths(2, timeZone).map((day) => startOfDay(day, timeZone));

  // Revenue = commission on the placements this recruiter made, as on the Reports page.
  const revenueForRange = async (from: Date, to: Date) =>
    revenueOf(
      await Placement.findAll({
        where: {
          ...theirPlacements,
          status: { [Op.in]: HIRED_PLACEMENTS },
          created_at: { [Op.gte]: from, [Op.lt]: to },
        },
        attributes: ["commission_amount", "salary_currency"],
      }),
    );

  // Response time = average hours between a submission coming in and the
  // recruiter first reviewing it, for submissions on this recruiter's jobs.
  const avgResponseHoursForRange = async (from: Date, to: Date) => {
    const result = (await Submission.findOne({
      where: { reviewed_at: { [Op.gte]: from, [Op.lt]: to } },
      include: onMyJobs,
      attributes: [[sequelize.fn("AVG", sequelize.literal(hoursDiffExpr("reviewed_at", "submitted_at"))), "avgHours"]],
      raw: true,
    })) as unknown as { avgHours: number | string | null } | null;
    const avg = result?.avgHours;
    return avg !== null && avg !== undefined ? Number(avg) : null;
  };

  const [
    totalJobs,
    activeJobs,
    totalSubmissions,
    newSubmissions,
    pendingSubmissions,
    totalPlacements,
    activePlacements,
    totalInterviews,
    upcomingInterviews,
    interviewsToday,
    quietJobs,
    overdueTasks,
    activeCandidates,
    thisMonth,
    lastMonth,
    avgResponseHours,
    lastMonthAvgResponseHours,
    newestPlacement,
  ] = await Promise.all([
    Job.count({ where: jobScope }),
    Job.count({ where: { [Op.and]: [jobScope, { status: "active" }] } }),
    Submission.count({ include: onMyJobs }),
    Submission.count({
      where: { submitted_at: { [Op.gte]: weekAgo } },
      include: onMyJobs,
    }),
    Submission.count({ where: awaitingReviewScope(), include: onMyJobs }),
    Placement.count({ where: { ...theirPlacements, status: { [Op.in]: HIRED_PLACEMENTS } } }),
    Placement.count({ where: { ...theirPlacements, status: "active" } }),
    countInterviews({}),
    countInterviews({ status: "scheduled", scheduled_at: { [Op.gte]: now } }),
    countInterviews({
      status: "scheduled",
      scheduled_at: { [Op.gte]: startOfDay(today, timeZone), [Op.lt]: startOfDay(tomorrow, timeZone) },
    }),
    Job.count({ where: { [Op.and]: [jobScope, quietJobScope()] } }),
    // The same tasks as on the Task Planner.
    Task.count({
      where: {
        ...taskScope(viewer),
        status: { [Op.in]: ["not_started", "in_progress"] },
        // A day, stored as its first moment in UTC.
        due_date: { [Op.lt]: new Date(today) },
      },
    }),
    // The candidate pool is shared, so this isn't limited to one recruiter.
    Candidate.count({ where: { availability_status: "available" } }),
    revenueForRange(startOfThisMonth, now),
    revenueForRange(startOfLastMonth, startOfThisMonth),
    avgResponseHoursForRange(startOfThisMonth, now),
    avgResponseHoursForRange(startOfLastMonth, startOfThisMonth),
    Placement.findOne({
      where: theirPlacements,
      attributes: ["salary_currency"],
      order: [["created_at", "DESC"]],
    }),
  ]);

  const percentChange = (current: number, previous: number) =>
    Math.round(((current - previous) / previous) * 1000) / 10;

  // Without revenue yet, in the currency this person last hired in.
  const revenue = asOneAmount(thisMonth, newestPlacement?.salary_currency);
  const revenueBefore = asOneAmount(lastMonth, revenue.currency ?? undefined);
  const isComparable = revenueBefore.amount > 0 && revenueBefore.currency === revenue.currency;

  return {
    overview: {
      totalJobs,
      activeJobs,
      totalSubmissions,
      newSubmissions,
      totalInterviews,
      upcomingInterviews,
      interviewsToday,
      quietJobs,
      overdueTasks,
      activeCandidates,
      pendingSubmissions,
      totalPlacements,
      activePlacements,
      totalRevenue: revenue.amount,
      revenueCurrency: revenue.currency,
      revenueChangePercent: isComparable ? percentChange(revenue.amount, revenueBefore.amount) : null,
      avgResponseHours,
      responseTimeChangePercent:
        avgResponseHours !== null && lastMonthAvgResponseHours
          ? percentChange(avgResponseHours, lastMonthAvgResponseHours)
          : null,
    },
  };
};

/** What employers look at first, and a profile can still be missing. */
const missingFromProfile = async (candidate: Candidate) => {
  const [skills, experiences] = await Promise.all([
    CandidateSkill.count({ where: { candidate_id: candidate.id } }),
    Experience.count({ where: { candidate_id: candidate.id } }),
  ]);
  const parts = {
    phone: Boolean(candidate.phone),
    location: Boolean(candidate.location),
    bio: Boolean(candidate.bio),
    skills: skills > 0 || Boolean(candidate.skills?.length),
    experience: experiences > 0,
    resume: Boolean(candidate.resume_url),
  };
  const missing = Object.entries(parts)
    .filter(([, present]) => !present)
    .map(([part]) => part);
  const total = Object.keys(parts).length;
  return { missing, percent: Math.round(((total - missing.length) / total) * 100) };
};

// Get candidate dashboard statistics
const getCandidateStats = async (userId: string) => {
  const candidate = await Candidate.findOne({ where: { user_id: userId } });
  if (!candidate) {
    throw createError("Candidate profile not found", 404);
  }

  const mine = { candidate_id: candidate.id };
  const upcoming = { status: "scheduled", scheduled_at: { [Op.gte]: new Date() } };
  const onMySubmissions = { model: Submission, as: "submission", where: mine };

  const [
    totalApplications,
    activeApplications,
    offers,
    placements,
    interviews,
    upcomingInterviews,
    nextInterview,
    profile,
  ] = await Promise.all([
    Submission.count({ where: mine }),
    Submission.count({ where: { ...mine, status: { [Op.notIn]: CLOSED_SUBMISSION_STATUSES } } }),
    Submission.count({ where: { ...mine, status: "offered" } }),
    Placement.count({ where: { ...mine, status: { [Op.in]: CURRENT_PLACEMENTS } } }),
    Interview.count({ include: [{ ...onMySubmissions, attributes: [] }] }),
    Interview.count({ where: upcoming, include: [{ ...onMySubmissions, attributes: [] }] }),
    Interview.findOne({
      where: upcoming,
      attributes: ["id", "scheduled_at"],
      include: [
        {
          ...onMySubmissions,
          attributes: ["id"],
          include: [{ model: Job, as: "job", attributes: ["title", "company_name"] }],
        },
      ],
      order: [["scheduled_at", "ASC"]],
    }),
    missingFromProfile(candidate),
  ]);

  return {
    overview: { totalApplications, activeApplications, interviews, upcomingInterviews, offers, placements },
    nextInterview: nextInterview && {
      id: nextInterview.id,
      scheduled_at: nextInterview.scheduled_at,
      job_title: nextInterview.submission?.job?.title,
      company_name: nextInterview.submission?.job?.company_name,
    },
    profile,
  };
};

// Get vendor dashboard statistics
const getVendorStats = async (userId: string) => {
  const mine = { submitted_by: userId };

  const [totalSubmissions, activeSubmissions, inInterviews, offers, placements, availableJobs] = await Promise.all([
    Submission.count({ where: mine }),
    Submission.count({ where: { ...mine, status: { [Op.notIn]: CLOSED_SUBMISSION_STATUSES } } }),
    Submission.count({ where: { ...mine, status: { [Op.in]: ["interview_scheduled", "interviewed"] } } }),
    Submission.count({ where: { ...mine, status: "offered" } }),
    Placement.count({ where: { vendor_id: userId, status: { [Op.in]: CURRENT_PLACEMENTS } } }),
    Job.count({ where: vendorJobScope() }),
  ]);

  return {
    overview: { totalSubmissions, activeSubmissions, inInterviews, offers, placements, availableJobs },
  };
};

interface Activity {
  type: "submission" | "application" | "automation" | "notice";
  submission_id?: string;
  /** The newest failed run of an automation. */
  run_id?: string;
  action: string;
  /** Done by the person who reads it, so no news to them. */
  is_own?: boolean;
  candidate?: string;
  /** What the automation was about. */
  record?: string;
  /** A message from an automation: its id, and the kind of record it is about with its id. */
  notice_id?: string;
  module?: string;
  record_id?: string;
  job?: string;
  company?: string;
  status?: string;
  timestamp?: Date;
}

/** One entry for each automation of this person that failed, with its newest failure. */
const failedAutomations = async (userId: string, limit: number): Promise<Activity[]> => {
  // By their actions: a run as a whole goes on while another action still waits.
  const failed = await AutomationStep.findAll({
    where: { status: "failed" },
    attributes: ["run_id"],
    include: [
      {
        model: AutomationRun,
        as: "run",
        attributes: [],
        required: true,
        where: { is_test: false },
        include: [
          { model: Automation, as: "automation", attributes: [], required: true, where: { created_by: userId } },
        ],
      },
    ],
    order: [["finished_at", "DESC"]],
    limit: limit * 2,
  });
  const runs = await AutomationRun.findAll({
    where: { id: failed.map(({ run_id }) => run_id) },
    attributes: ["id", "automation_id", "record_label", "finished_at", "created_at"],
    include: [{ model: Automation, as: "automation", attributes: ["name"], where: { created_by: userId } }],
    order: [["finished_at", "DESC"]],
    limit,
  });
  const newest = runs.filter((run, index) => {
    const first = runs.findIndex(({ automation_id }) => automation_id === run.automation_id);
    return first === index;
  });
  return newest.map((run) => ({
    type: "automation",
    run_id: run.id,
    action: `Event failed: ${run.automation?.name}`,
    record: run.record_label,
    timestamp: run.finished_at ?? run.created_at,
  }));
};

/** What automations wanted this person to know. */
const notices = async (userId: string, limit: number): Promise<Activity[]> => {
  const newest = await Notification.findAll({
    where: { user_id: userId },
    order: [["created_at", "DESC"]],
    limit,
  });
  return newest.map(({ id, title, module, record_id, created_at }) => ({
    type: "notice",
    notice_id: id,
    action: title,
    module,
    record_id,
    timestamp: created_at,
  }));
};

const STAGES: Partial<Record<Submission["status"], string>> = {
  under_review: "under review",
  shortlisted: "shortlisted",
  initial_scanning: "in screening",
  interview_scheduled: "interview scheduled",
  interviewed: "interviewed",
  first_round: "in the first round",
  technical_round: "in the technical round",
  final_round: "in the final round",
  offered: "offer made",
  hired: "hired",
  rejected: "rejected",
  withdrawn: "withdrawn",
};

// Get recent activity feed
export const getRecentActivity = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;
  const userRole = req.user?.role;

  const { limit = 20 } = req.query;

  let activities: Activity[] = [];

  if (userRole === "recruiter") {
    // Get recent submissions for recruiter's jobs
    const submissions = await Submission.findAll({
      include: [
        {
          model: Job,
          as: "job",
          where: jobStaffScope(req.user!),
          attributes: ["id", "job_id", "title"],
        },
        {
          model: Candidate,
          as: "candidate",
          attributes: ["id", "first_name", "last_name"],
        },
      ],
      order: [["updated_at", "DESC"]],
      limit: Number(limit),
    });

    const fromSubmissions = submissions.map((submission): Activity => ({
      type: "submission",
      submission_id: submission.id,
      action:
        submission.status === "submitted"
          ? `Application for ${submission.job?.title}`
          : `${submission.job?.title}: ${STAGES[submission.status] ?? "application updated"}`,
      candidate: [submission.candidate?.first_name, submission.candidate?.last_name].filter(Boolean).join(" "),
      job: submission.job?.title,
      status: submission.status,
      is_own: submission.status_history?.at(-1)?.by === userId,
      timestamp: submission.updated_at,
    }));
    activities = [
      ...fromSubmissions,
      ...(await failedAutomations(userId!, Number(limit))),
      ...(await notices(userId!, Number(limit))),
    ]
      .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))
      .slice(0, Number(limit));
  } else if (userRole === "candidate") {
    // Get candidate's recent submissions
    const candidate = await Candidate.findOne({ where: { user_id: userId } });
    if (candidate) {
      const submissions = await Submission.findAll({
        where: { candidate_id: candidate.id },
        include: [
          {
            model: Job,
            as: "job",
            attributes: ["id", "job_id", "title", "company_name"],
          },
        ],
        order: [["updated_at", "DESC"]],
        limit: Number(limit),
      });

      activities = submissions.map((submission) => ({
        type: "application",
        submission_id: submission.id,
        action: submission.job?.title ?? "Application",
        job: submission.job?.title,
        company: submission.job?.company_name,
        status: submission.status,
        timestamp: submission.updated_at,
      }));
    }
  } else if (userRole === "vendor") {
    const submissions = await Submission.findAll({
      where: { submitted_by: userId },
      include: [
        { model: Job, as: "job", attributes: ["id", "job_id", "title", "company_name"] },
        { model: Candidate, as: "candidate", attributes: ["id", "first_name", "last_name"] },
      ],
      order: [["updated_at", "DESC"]],
      limit: Number(limit),
    });

    activities = submissions.map((submission) => ({
      type: "submission",
      submission_id: submission.id,
      action: submission.job?.title ?? "Submission",
      candidate: [submission.candidate?.first_name, submission.candidate?.last_name].filter(Boolean).join(" "),
      job: submission.job?.title,
      company: submission.job?.company_name,
      status: submission.status,
      timestamp: submission.updated_at,
    }));
  }

  res.json({
    success: true,
    data: { activities },
  });
});
