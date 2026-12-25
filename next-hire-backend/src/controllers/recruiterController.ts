import { DEFAULT_COUNTRY } from "../utils/country";
import { Response } from "express";
import { literal, Op } from "sequelize";
import {
  User,
  Recruiter,
  Vendor,
  Job,
  Submission,
  Candidate,
  CandidateSkill,
  Experience,
  Education,
  Interview,
  Task,
  BusinessPartner,
  BusinessPartnerContact,
  JobProfitability,
  JobTeamMember,
  sequelize,
} from "../models";
import { emailInterviewToCandidate, saveScheduledInterview, syncPlacement } from "../services/hiringService";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { AuthenticatedRequest } from "../middleware/auth";
import { logger } from "../utils/logger";
import { mayUseAi } from "../middleware/rateLimits";
import { runInBackground } from "../utils/background";
import { editableFields } from "../access/fields";
import { assertRecruiters } from "../access/people";
import { RULES } from "../access/rules";
import { assertMayAssignJob, jobStaffScope, quietJobScope } from "../utils/jobPermissions";
import { prepareNotesAndAttachmentsForResponse } from "../utils/notesAndAttachments";
import { createNoteHandlers } from "../utils/noteHandlers";
import { scoreJobFit } from "../services/aiParsingService";
import { buildCandidateProfileText, skillNamesOf, buildJobEmbeddingText } from "./candidateSearchController";
import { estimatePayRate } from "../services/aiParsingService";
import {
  getPayRatePromptOf,
  savePayRatePromptOf,
  fillTemplate,
  DEFAULT_PAY_RATE_PROMPT,
} from "../services/settingsService";
import {
  buildPagination,
  getFacetOptions,
  ListFields,
  parseListQuery,
  parsePaging,
  searchAny,
} from "../utils/listQuery";
import { JOB_LIST_ATTRIBUTES } from "../utils/listAttributes";
import { withSubmissionCounts } from "../utils/submissionCounts";
import { userNames } from "../utils/userNames";
import type { Conditions } from "../types/records";

// Shared `include` for resolving Job's people/client references to
// human-readable data instead of raw UUIDs.
const jobPersonAttributes = ["id", "email", "status"];
const jobPersonInclude = (as: string) => ({
  model: User,
  as,
  attributes: jobPersonAttributes,
  required: false,
  include: [
    {
      model: Recruiter,
      as: "recruiterProfile",
      attributes: ["first_name", "last_name", "phone"],
      required: false,
    },
  ],
});

export const jobDetailIncludes = [
  jobPersonInclude("creator"),
  jobPersonInclude("assignee"),
  jobPersonInclude("primaryRecruiter"),
  jobPersonInclude("accountManager"),
  {
    model: BusinessPartner,
    as: "client",
    attributes: ["id", "name", "primary_email", "primary_phone"],
    required: false,
  },
  {
    model: BusinessPartnerContact,
    as: "clientContact",
    attributes: ["id", "name", "title", "email", "phone"],
    required: false,
  },
  {
    model: JobTeamMember,
    as: "teamMembers",
    required: false,
    include: [jobPersonInclude("member")],
  },
];

// Get recruiter profile
export const getProfile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;

  const user = await User.findByPk(userId, {
    include: [
      {
        model: Recruiter,
        as: "recruiterProfile",
      },
    ],
  });

  if (!user || !user.recruiterProfile) {
    throw createError("Recruiter profile not found", 404);
  }

  res.json({
    success: true,
    data: {
      user: {
        id: user.id,
        email: user.email,
        status: user.status,
      },
      profile: user.recruiterProfile,
    },
  });
});

// Update recruiter profile
export const updateProfile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;
  const { first_name, last_name, phone, company_name, company_website, job_title, department, bio } = req.body;

  const recruiter = await Recruiter.findOne({ where: { user_id: userId } });
  if (!recruiter) {
    throw createError("Recruiter profile not found", 404);
  }

  const updatedRecruiter = await recruiter.update({
    first_name,
    last_name,
    phone,
    company_name,
    company_website,
    job_title,
    department,
    bio,
  });

  res.json({
    success: true,
    message: "Profile updated successfully",
    data: updatedRecruiter,
  });
});

// Get the recruiter's monthly goals (Dashboard's "Set Goals" quick action)
export const getGoals = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;

  const recruiter = await Recruiter.findOne({ where: { user_id: userId } });
  if (!recruiter) {
    throw createError("Recruiter profile not found", 404);
  }

  res.json({
    success: true,
    data: { goals: recruiter.monthly_goals || {} },
  });
});

// Set/update the recruiter's monthly goals
export const updateGoals = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;
  const { placements, revenue, submissions } = req.body;

  const recruiter = await Recruiter.findOne({ where: { user_id: userId } });
  if (!recruiter) {
    throw createError("Recruiter profile not found", 404);
  }

  await recruiter.update({
    monthly_goals: {
      placements: placements !== undefined ? Number(placements) : undefined,
      revenue: revenue !== undefined ? Number(revenue) : undefined,
      submissions: submissions !== undefined ? Number(submissions) : undefined,
    },
  });

  res.json({
    success: true,
    message: "Goals updated successfully",
    data: { goals: recruiter.monthly_goals },
  });
});

// List recruiter users, for Primary Recruiter / Account Manager / Assigned To dropdowns
export const listTeamMembers = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
  const members = await User.findAll({
    where: { role: "recruiter", status: "active" },
    attributes: ["id", "email"],
    include: [
      {
        model: Recruiter,
        as: "recruiterProfile",
        attributes: ["first_name", "last_name"],
        required: false,
      },
    ],
    order: [["email", "ASC"]],
  });

  res.json({
    success: true,
    data: { members },
  });
});

const WORK_SCHEDULE_LABELS: Record<string, string> = {
  day_shift: "Day shift",
  night_shift: "Night shift",
  rotating_shift: "Rotating shift",
  flexible: "Flexible",
};

const formatExperienceLevel = (min?: number, max?: number): string => {
  if (min !== undefined && min !== null && max !== undefined && max !== null) {
    return `${min}-${max} years`;
  }
  if (min !== undefined && min !== null) return `Minimum ${min} years`;
  if (max !== undefined && max !== null) return `Up to ${max} years`;
  return "Not specified";
};

// Estimates a market pay/bill rate range for a job via Gemini, using the
// recruiter's own prompt template, and persists it on the job. Non-fatal:
// if AI estimation fails or is unavailable, the job is left without an
// estimate rather than blocking the caller.
export async function triggerPayRateEstimation(jobId: string, userId: string): Promise<void> {
  const job = await Job.findByPk(jobId);
  if (!job) return;

  const currency = job.salary_currency || "USD";
  const promptTemplate = await getPayRatePromptOf(userId);
  const instructions = fillTemplate(promptTemplate, {
    job_title: job.title || "this role",
    location: job.location || "Not specified",
    currency,
    skills: (job.required_skills || []).join(", ") || "Not specified",
    experience_level: formatExperienceLevel(job.experience_min, job.experience_max),
    work_schedule: job.work_schedule ? WORK_SCHEDULE_LABELS[job.work_schedule] : "Not specified",
    job_description: (job.description || "").slice(0, 3000),
  });

  const estimate = await estimatePayRate(instructions, currency);
  if (!estimate) return;

  await job.update({
    ai_estimated_pay_min: estimate.min,
    ai_estimated_pay_max: estimate.max,
    ai_estimated_pay_currency: estimate.currency,
    ai_estimated_pay_basis: estimate.basis,
    ai_estimated_pay_rationale: estimate.rationale,
    ai_estimated_pay_at: new Date(),
  });
}

// Get the recruiter's own (or the default) pay-rate-estimation prompt template
export const getPayRatePrompt = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const prompt = await getPayRatePromptOf(req.user!.userId);
  res.json({ success: true, data: { prompt, default: DEFAULT_PAY_RATE_PROMPT } });
});

// Update the recruiter's own pay-rate-estimation prompt template
export const updatePayRatePrompt = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const saved = await savePayRatePromptOf(req.user!.userId, req.body.prompt);
  res.json({ success: true, message: "Prompt updated successfully", data: { prompt: saved } });
});

// Re-run the AI pay rate estimate for an existing job (manual refresh)
export const reestimateJobPayRate = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;

  const job = await Job.findByPk(jobId);
  if (!job) {
    throw createError("Job not found", 404);
  }

  await triggerPayRateEstimation(jobId, req.user!.userId);
  const updatedJob = await Job.findByPk(jobId);

  res.json({
    success: true,
    message: "Pay rate estimate updated",
    data: {
      ai_estimated_pay_min: updatedJob?.ai_estimated_pay_min,
      ai_estimated_pay_max: updatedJob?.ai_estimated_pay_max,
      ai_estimated_pay_currency: updatedJob?.ai_estimated_pay_currency,
      ai_estimated_pay_basis: updatedJob?.ai_estimated_pay_basis,
      ai_estimated_pay_rationale: updatedJob?.ai_estimated_pay_rationale,
      ai_estimated_pay_at: updatedJob?.ai_estimated_pay_at,
    },
  });
});

// Create a new job
export const createJob = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;
  const {
    title,
    description,
    external_description,
    company_name,
    location,
    city,
    state,
    country,
    job_type,
    salary_min,
    salary_max,
    salary_currency,
    bill_rate_min,
    bill_rate_max,
    experience_min,
    experience_max,
    required_skills,
    preferred_skills,
    education_requirements,
    work_schedule,
    priority,
    positions_available,
    max_submissions_allowed,
    vendor_eligible,
    remote_work_allowed,
    start_date,
    end_date,
    application_deadline,
    assigned_to,
    business_partner_id,
    client_contact_id,
    primary_recruiter_id,
    account_manager_id,
    status, // Allow status to be set from frontend
  } = req.body;

  // The Client dropdown sends business_partner_id; company_name (used by
  // every other job listing/display) is kept in sync from the partner's
  // name rather than trusted from the client, so the two can never drift.
  let resolvedCompanyName = company_name;
  if (business_partner_id) {
    const client = await BusinessPartner.findByPk(business_partner_id);
    if (!client) {
      throw createError("Selected client was not found", 400);
    }
    resolvedCompanyName = client.name;
  }

  try {
    const job = await Job.create({
      title,
      description,
      external_description,
      company_name: resolvedCompanyName,
      business_partner_id: business_partner_id || undefined,
      client_contact_id: client_contact_id || undefined,
      location,
      city,
      state,
      country: country || DEFAULT_COUNTRY,
      job_type,
      salary_min,
      salary_max,
      salary_currency: salary_currency || "USD",
      bill_rate_min,
      bill_rate_max,
      experience_min,
      experience_max,
      required_skills: required_skills || [],
      preferred_skills: preferred_skills || [],
      education_requirements,
      work_schedule: work_schedule || undefined,
      priority: priority || "medium",
      positions_available: positions_available || 1,
      max_submissions_allowed,
      vendor_eligible: vendor_eligible !== false, // Default to true
      remote_work_allowed: remote_work_allowed || false,
      start_date,
      end_date,
      application_deadline,
      created_by: userId!,
      primary_recruiter_id: primary_recruiter_id || undefined,
      account_manager_id: account_manager_id || undefined,
      // "Assigned To" defaults to the Primary Recruiter when not set
      // explicitly, falling back to whoever is creating the job.
      assigned_to: assigned_to || primary_recruiter_id || userId,
      status: status || "active", // Use provided status or default to active
    });

    logger.info(`Job created successfully: ${job.job_id} by user ${userId}`);

    res.status(201).json({
      success: true,
      message: "Job created successfully",
      data: job,
    });

    // Fire-and-forget: don't make job creation wait on the AI call.
    runInBackground("pay rate estimate", async () => {
      if (await mayUseAi(userId)) await triggerPayRateEstimation(job.id, userId!);
    });
  } catch (error) {
    logger.error("Error creating job:", error);
    throw error; // Let asyncHandler handle it
  }
});

// Update a job
export const updateJob = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;
  const userId = req.user?.userId;

  const job = await Job.findByPk(jobId);
  if (!job) {
    throw createError("Job not found", 404);
  }

  assertMayAssignJob(job, userId, req.body.assigned_to);
  const updateData: Record<string, unknown> = editableFields("job", req.body);

  // Keep company_name in sync with the selected client (see createJob).
  if (updateData.business_partner_id) {
    const client = await BusinessPartner.findByPk(String(updateData.business_partner_id));
    if (!client) {
      throw createError("Selected client was not found", 400);
    }
    updateData.company_name = client.name;
  }

  await job.update(updateData);

  const updatedJob = await Job.findByPk(jobId, { include: jobDetailIncludes });

  res.json({
    success: true,
    message: "Job updated successfully",
    data: updatedJob,
  });
});

const submissionCountSql = '(SELECT COUNT(*) FROM "submissions" WHERE "submissions"."job_id" = "Job"."id")';

const jobListFields: ListFields = {
  job_id: { path: "job_id", filterable: false },
  title: { path: "title", filterable: false },
  company_name: { path: "company_name" },
  location: { path: "location" },
  job_type: { path: "job_type" },
  status: { path: "status" },
  priority: { path: "priority" },
  salary: { path: "salary_min", filterable: false },
  assigned_to: {
    path: "assigned_to",
    sort: ["assignee->recruiterProfile.first_name", "assignee->recruiterProfile.last_name"],
    labels: userNames,
  },
  submissions: { path: "id", sort: [literal(submissionCountSql)], filterable: false },
  application_deadline: { path: "application_deadline", filterable: false },
  created_at: { path: "created_at", filterable: false },
};

// The team roster is a one-to-many join the list doesn't show.
const jobListIncludes = jobDetailIncludes.filter((include) => include.as !== "teamMembers");

const buildJobListWhere = (req: AuthenticatedRequest, filterConditions: Conditions[] = []) => {
  const { status, priority, job_type, search, created_by_me, quiet } = req.query;
  const userId = req.user?.userId;

  // Every condition is a separate AND entry, so a search or filter can only
  // narrow what the person may see, never replace it.
  const conditions: Conditions[] = [
    created_by_me === "true" ? { created_by: userId } : jobStaffScope(userId),
    ...filterConditions,
  ];
  if (quiet === "true") conditions.push(quietJobScope());
  if (status) conditions.push({ status });
  if (priority) conditions.push({ priority });
  if (job_type) conditions.push({ job_type });
  if (search) conditions.push(searchAny(search, ["job_id", "title", "company_name", "location"]));
  return { [Op.and]: conditions };
};

// List jobs with filters and pagination
export const listJobs = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  if (req.query.facet) {
    const options = await getFacetOptions(Job, jobListFields, String(req.query.facet), jobStaffScope(req.user?.userId));
    res.json({ success: true, data: { options } });
    return;
  }

  const { page, limit, offset, order, filterConditions } = parseListQuery(req.query, {
    fields: jobListFields,
  });

  const { rows: jobs, count: total } = await Job.findAndCountAll({
    where: buildJobListWhere(req, filterConditions),
    attributes: JOB_LIST_ATTRIBUTES,
    include: jobListIncludes,
    order,
    limit,
    offset,
    subQuery: false,
    distinct: true,
  });

  res.json({
    success: true,
    data: {
      jobs: await withSubmissionCounts(jobs),
      pagination: buildPagination(total, page, limit),
    },
  });
});

// KPI cards for the Jobs list page. Computed as real aggregates over the
// recruiter's whole scoped job set (same "staffed on this job" scope as
// listJobs' default view), not just the current page of results - otherwise
// these silently undercount once there are more jobs than one page.
export const getJobStats = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;

  const scopeWhere = jobStaffScope(userId);

  const [myJobs, activeJobs, onHoldJobs, highPriorityJobs, quietJobs, totalSubmissions] = await Promise.all([
    Job.count({ where: scopeWhere }),
    Job.count({ where: { ...scopeWhere, status: "active" } }),
    Job.count({ where: { ...scopeWhere, status: "paused" } }),
    Job.count({ where: { ...scopeWhere, priority: "high" } }),
    Job.count({ where: { ...scopeWhere, ...quietJobScope() } }),
    Submission.count({
      include: [{ model: Job, as: "job", where: scopeWhere, attributes: [] }],
    }),
  ]);

  res.json({
    success: true,
    data: { myJobs, activeJobs, onHoldJobs, highPriorityJobs, quietJobs, totalSubmissions },
  });
});

// Export jobs as CSV
export const exportJobsCsv = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { filterConditions } = parseListQuery(req.query, { fields: jobListFields });

  const jobs = await Job.findAll({
    where: buildJobListWhere(req, filterConditions),
    attributes: JOB_LIST_ATTRIBUTES,
    order: [["created_at", "DESC"]],
  });

  const header = [
    "job_id",
    "title",
    "company_name",
    "location",
    "job_type",
    "status",
    "priority",
    "salary_min",
    "salary_max",
    "experience_min",
    "experience_max",
    "vendor_eligible",
    "remote_work_allowed",
    "created_at",
  ];

  const rows = jobs.map((job) =>
    [
      job.job_id,
      job.title,
      job.company_name,
      job.location,
      job.job_type,
      job.status,
      job.priority,
      job.salary_min ?? "",
      job.salary_max ?? "",
      job.experience_min ?? "",
      job.experience_max ?? "",
      job.vendor_eligible,
      job.remote_work_allowed,
      job.created_at?.toISOString() ?? "",
    ]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(","),
  );

  const csv = [header.join(","), ...rows].join("\n");

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", 'attachment; filename="jobs_export.csv"');
  res.send(csv);
});

// Get job details with submissions
export const getJobDetails = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;

  const job = await Job.findByPk(jobId, { include: jobDetailIncludes });

  if (!job) {
    throw createError("Job not found", 404);
  }

  // Get submission count
  const submissionCount = await Submission.count({
    where: { job_id: jobId },
  });

  res.json({
    success: true,
    data: {
      job,
      submission_count: submissionCount,
    },
  });
});

// List a job's free-form team roster (beyond the 4 fixed singular roles)
export const listJobTeamMembers = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;

  const job = await Job.findByPk(jobId);
  if (!job) {
    throw createError("Job not found", 404);
  }

  const teamMembers = await JobTeamMember.findAll({
    where: { job_id: jobId },
    include: [jobPersonInclude("member")],
    order: [["created_at", "ASC"]],
  });

  res.json({ success: true, data: { teamMembers } });
});

// Add a person to a job's team roster
export const addJobTeamMember = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;
  const { user_id, role } = req.body;
  const userId = req.user?.userId;

  const job = await Job.findByPk(jobId);
  if (!job) {
    throw createError("Job not found", 404);
  }

  await assertRecruiters([user_id]);

  const existing = await JobTeamMember.findOne({ where: { job_id: jobId, user_id } });
  if (existing) {
    throw createError("This person is already on the job's team", 409);
  }

  const teamMember = await JobTeamMember.create({
    job_id: jobId,
    user_id,
    role: role || "other",
    added_by: userId!,
  });

  const createdTeamMember = await JobTeamMember.findByPk(teamMember.id, {
    include: [jobPersonInclude("member")],
  });

  res.status(201).json({
    success: true,
    message: "Team member added",
    data: { teamMember: createdTeamMember },
  });
});

// Change an existing team member's role (the management dialog's per-row
// role dropdown edits in place rather than remove+re-add, which would lose
// added_by/created_at).
export const updateJobTeamMember = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { teamMemberId } = req.params;
  const { role } = req.body;

  const teamMember = await JobTeamMember.findByPk(teamMemberId, {
    include: [{ model: Job, as: "job" }],
  });
  if (!teamMember) {
    throw createError("Team member not found", 404);
  }

  await teamMember.update({ role });

  const updatedTeamMember = await JobTeamMember.findByPk(teamMemberId, {
    include: [jobPersonInclude("member")],
  });

  res.json({
    success: true,
    message: "Team member updated",
    data: { teamMember: updatedTeamMember },
  });
});

// Remove a person from a job's team roster
export const removeJobTeamMember = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { teamMemberId } = req.params;

  const teamMember = await JobTeamMember.findByPk(teamMemberId, {
    include: [{ model: Job, as: "job" }],
  });
  if (!teamMember) {
    throw createError("Team member not found", 404);
  }

  await teamMember.destroy();

  res.json({ success: true, message: "Team member removed" });
});

const jobNoteHandlers = createNoteHandlers<Job>({
  idParam: "jobId",
  entityLabel: "job",
  findRecord: (id) => Job.findByPk(id),
});

export const addJobNote = jobNoteHandlers.addNote;
export const updateJobNote = jobNoteHandlers.updateNote;
export const deleteJobNote = jobNoteHandlers.deleteNote;
export const addJobAttachment = jobNoteHandlers.addAttachment;
export const deleteJobAttachment = jobNoteHandlers.deleteAttachment;

// Get a job's profitability breakdown (creates a zeroed-out row on first view)
export const getJobProfitability = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;
  const userId = req.user?.userId;

  const job = await Job.findByPk(jobId);
  if (!job) {
    throw createError("Job not found", 404);
  }

  let profitability = await JobProfitability.findOne({ where: { job_id: jobId } });
  if (!profitability) {
    profitability = await JobProfitability.create({ job_id: jobId, updated_by: userId });
  }

  res.json({
    success: true,
    data: { profitability },
  });
});

// Create or update a job's profitability breakdown
export const updateJobProfitability = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;
  const userId = req.user?.userId;
  const { revenue, direct_cost, overheads, one_time_costs } = req.body;

  const job = await Job.findByPk(jobId);
  if (!job) {
    throw createError("Job not found", 404);
  }

  let profitability = await JobProfitability.findOne({ where: { job_id: jobId } });
  if (!profitability) {
    profitability = await JobProfitability.create({ job_id: jobId, updated_by: userId });
  }

  await profitability.update({
    revenue: revenue !== undefined ? revenue : profitability.revenue,
    direct_cost: direct_cost !== undefined ? direct_cost : profitability.direct_cost,
    overheads: overheads !== undefined ? overheads : profitability.overheads,
    one_time_costs: one_time_costs !== undefined ? one_time_costs : profitability.one_time_costs,
    updated_by: userId,
  });

  res.json({
    success: true,
    message: "Profitability updated successfully",
    data: { profitability },
  });
});

// Source candidates into a job's sourcing funnel (recruiter-initiated)
export const sourceCandidates = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;
  const { candidate_ids, ai_scores } = req.body as {
    candidate_ids: string[];
    ai_scores?: Record<string, number>;
  };
  const userId = req.user?.userId;

  if (!candidate_ids || !Array.isArray(candidate_ids) || candidate_ids.length === 0) {
    throw createError("candidate_ids array is required", 400);
  }

  const job = await Job.findByPk(jobId);
  if (!job) throw createError("Job not found", 404);

  const results: Submission[] = [];
  const skipped: string[] = [];

  for (const candidateId of candidate_ids) {
    const candidate = await Candidate.findByPk(candidateId);
    if (!candidate) {
      skipped.push(candidateId);
      continue;
    }

    const existing = await Submission.findOne({
      where: { job_id: jobId, candidate_id: candidateId },
    });

    if (existing) {
      skipped.push(candidateId);
      continue;
    }

    const score = ai_scores?.[candidateId];

    const submission = await Submission.create({
      job_id: jobId,
      candidate_id: candidateId,
      submitted_by: userId!,
      status: "new_candidate",
      submitted_at: new Date(),
      ai_score: typeof score === "number" ? Math.round(score) : undefined,
    });

    results.push(submission);
  }

  res.json({
    success: true,
    message: `${results.length} candidate(s) added to sourcing funnel`,
    data: { added: results, skipped },
  });
});

// Get submissions for a job
export const getJobSubmissions = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;
  const { status, sort_by = "submitted_at", sort_order = "DESC" } = req.query;

  const { page, limit, offset } = parsePaging(req.query, 20);

  const job = await Job.findByPk(jobId);
  if (!job) {
    throw createError("Job not found", 404);
  }

  // Build where conditions
  const whereConditions: Conditions = { job_id: jobId };
  if (status) {
    whereConditions.status = status;
  }

  const { rows: submissions, count: total } = await Submission.findAndCountAll({
    where: whereConditions,
    include: [
      {
        model: Candidate,
        as: "candidate",
        include: [
          {
            model: User,
            as: "user",
            attributes: ["id", "email"],
          },
        ],
      },
      {
        model: User,
        as: "submitter",
        attributes: ["id", "email"],
      },
    ],
    order: [[sort_by as string, sort_order as string]],
    limit,
    offset,
  });

  res.json({
    success: true,
    data: {
      submissions,
      pagination: buildPagination(total, page, limit),
    },
  });
});

// Get submission details
export const getSubmissionDetails = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { submissionId } = req.params;

  const submission = await Submission.findByPk(submissionId, {
    include: [
      {
        model: Job,
        as: "job",
        include: [
          {
            model: BusinessPartner,
            as: "client",
            required: false,
          },
          {
            model: BusinessPartnerContact,
            as: "clientContact",
            attributes: ["id", "name", "title", "email", "phone"],
            required: false,
          },
        ],
      },
      {
        model: Candidate,
        as: "candidate",
        include: [
          {
            model: User,
            as: "user",
            attributes: ["id", "email"],
          },
          {
            model: CandidateSkill,
            as: "candidateSkills",
            required: false,
          },
        ],
      },
      {
        model: User,
        as: "submitter",
        attributes: ["id", "email"],
        include: [
          { model: Recruiter, as: "recruiterProfile", attributes: ["first_name", "last_name"], required: false },
          { model: Vendor, as: "vendorProfile", attributes: ["company_name", "contact_person_name"], required: false },
        ],
      },
      {
        model: User,
        as: "reviewer",
        attributes: ["id", "email"],
        include: [
          { model: Recruiter, as: "recruiterProfile", attributes: ["first_name", "last_name"], required: false },
        ],
      },
    ],
  });

  if (!submission) {
    throw createError("Submission not found", 404);
  }

  // Get interviews for this submission
  const interviews = await Interview.findAll({
    where: { submission_id: submissionId },
    include: [
      {
        model: User,
        as: "interviewer",
        attributes: ["id", "email"],
      },
    ],
    order: [["scheduled_at", "ASC"]],
  });

  res.json({
    success: true,
    data: {
      submission: await prepareNotesAndAttachmentsForResponse(submission),
      interviews,
    },
  });
});

const submissionNoteHandlers = createNoteHandlers<Submission>({
  idParam: "submissionId",
  entityLabel: "submission",
  mirrorToNotesField: true,
  findRecord: (id) => Submission.findByPk(id),
});

export const addSubmissionNote = submissionNoteHandlers.addNote;
export const updateSubmissionNote = submissionNoteHandlers.updateNote;
export const deleteSubmissionNote = submissionNoteHandlers.deleteNote;
export const addSubmissionAttachment = submissionNoteHandlers.addAttachment;

// "Assign to AI Agent" - have Gemini (re-)evaluate this candidate against the
// job and persist the result as ai_score/ai_reasoning, reusing the exact same
// scoring path Manual Search uses (buildJobEmbeddingText/buildCandidateProfileText
// + scoreJobFit), so this is never a fabricated number or narrative.
export const assignSubmissionAiAgent = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { submissionId } = req.params;

  const submission = await Submission.findByPk(submissionId, {
    include: [
      { model: Job, as: "job" },
      {
        model: Candidate,
        as: "candidate",
        include: [
          { model: Experience, as: "experiences", required: false, order: [["start_date", "DESC"]], limit: 3 },
          { model: Education, as: "education", required: false, order: [["start_date", "DESC"]], limit: 2 },
          { model: CandidateSkill, as: "candidateSkills", required: false },
        ],
      },
    ],
  });

  if (!submission) {
    throw createError("Submission not found", 404);
  }

  const job = submission.job!;
  const candidate = submission.candidate!;

  const result = await scoreJobFit(buildJobEmbeddingText(job), buildCandidateProfileText(candidate));
  if (!result) {
    throw createError("AI scoring is temporarily unavailable. Please try again later.", 503);
  }

  await submission.update({
    ai_score: Math.round(result.score),
    ai_reasoning: result.reasoning,
  });

  res.json({
    success: true,
    message: `AI agent scored this candidate at ${Math.round(result.score)}%`,
    data: { ai_score: Math.round(result.score), ai_reasoning: result.reasoning },
  });
});

// Other active jobs that might suit this candidate, ranked by real
// required/preferred skill overlap (deterministic, no AI call) - used by the
// Pitch tab's "Other Jobs of Interest" section.
export const getRelatedJobsForSubmission = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { submissionId } = req.params;

  const submission = await Submission.findByPk(submissionId, {
    include: [
      { model: Job, as: "job" },
      {
        model: Candidate,
        as: "candidate",
        include: [{ model: CandidateSkill, as: "candidateSkills", required: false }],
      },
    ],
  });

  if (!submission) {
    throw createError("Submission not found", 404);
  }

  const candidate = submission.candidate;
  const candidateSkillNames = skillNamesOf(candidate);
  const candidateSkills = new Set(candidateSkillNames.map((s) => s.toLowerCase()));

  const otherJobs = await Job.findAll({
    where: { status: "active", id: { [Op.ne]: submission.job_id } },
    attributes: [
      "id",
      "job_id",
      "title",
      "company_name",
      "location",
      "job_type",
      "salary_min",
      "salary_max",
      "required_skills",
      "preferred_skills",
    ],
    limit: 50,
  });

  const ranked = otherJobs
    .map((job) => {
      const skills = [...(job.required_skills || []), ...(job.preferred_skills || [])];
      const matchedSkills = skills.filter((s) => candidateSkills.has(s.toLowerCase()));
      const matchScore = skills.length ? Math.round((matchedSkills.length / skills.length) * 100) : 0;
      return { job, matchScore, matchedSkills };
    })
    .filter((r) => r.matchScore > 0)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 3);

  res.json({
    success: true,
    data: { jobs: ranked },
  });
});

// Update submission status
export const updateSubmissionStatus = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { submissionId } = req.params;
  const { status, notes } = req.body;
  const userId = req.user?.userId;

  const submission = await Submission.findByPk(submissionId, {
    include: [{ model: Job, as: "job" }],
  });

  if (!submission) {
    throw createError("Submission not found", 404);
  }

  const statusHistory = submission.status_history || [];
  if (status !== submission.status) {
    statusHistory.push({
      from: submission.status,
      to: status,
      by: userId,
      at: new Date().toISOString(),
      notes: notes || undefined,
    });
  }

  const updatedSubmission = await sequelize.transaction(async (transaction) => {
    await submission.update(
      {
        status,
        notes: notes || submission.notes,
        status_history: statusHistory,
        reviewed_by: userId!,
        reviewed_at: new Date(),
      },
      { transaction },
    );
    if (status === "offered" || status === "hired") {
      await syncPlacement(submission, status, userId!, transaction);
    }
    return submission;
  });

  logger.info(`Submission ${submissionId} status updated to ${status} by user ${userId}`);

  res.json({
    success: true,
    message: "Submission status updated successfully",
    data: updatedSubmission,
  });
});

// Schedule an interview
export const scheduleInterview = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { submissionId } = req.params;
  const { interviewer_id, interview_type, scheduled_at, duration_minutes, location, meeting_link } = req.body;
  const userId = req.user?.userId;

  const submission = await Submission.findByPk(submissionId, {
    include: [
      { model: Job, as: "job" },
      {
        model: Candidate,
        as: "candidate",
        include: [{ model: User, as: "user" }],
      },
    ],
  });

  if (!submission) {
    throw createError("Submission not found", 404);
  }

  const { interview, isNew } = await saveScheduledInterview(
    submission,
    {
      interviewer_id,
      interview_type,
      scheduled_at,
      duration_minutes,
      location,
      meeting_link,
    },
    userId!,
  );

  logger.info(`Interview scheduled/updated for submission ${submissionId} by user ${userId}`);

  emailInterviewToCandidate(interview, {
    to: submission.candidate?.user?.email,
    jobTitle: submission.job?.title,
    isNew,
  });

  res.status(isNew ? 201 : 200).json({
    success: true,
    message: isNew ? "Interview scheduled" : "This submission's interview was moved",
    data: interview,
  });
});

/** A task can be about a job, a submission or a client. Only for those who work on it. */
const assertMayUseTaskSubject = async ({ user, method, query, body }: AuthenticatedRequest) => {
  const { job_id, submission_id, business_partner_id } = method === "GET" ? query : body;
  if (job_id) await RULES["job.manage"].assertAllowed(user!, String(job_id));
  if (submission_id) await RULES["submission.manage"].assertAllowed(user!, String(submission_id));
  if (business_partner_id) await RULES["client.manage"].assertAllowed(user!, String(business_partner_id));
};

// Create a task
export const createTask = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;
  const {
    title,
    description,
    assigned_to,
    priority,
    due_date,
    planned_completion_date,
    job_id,
    submission_id,
    business_partner_id,
  } = req.body;

  await assertMayUseTaskSubject(req);

  const task = await Task.create({
    title,
    description,
    assigned_to: assigned_to || userId,
    created_by: userId!,
    priority: priority || "medium",
    due_date,
    planned_completion_date,
    job_id,
    submission_id,
    business_partner_id,
  });

  const createdTask = await Task.findByPk(task.id, {
    include: [jobPersonInclude("assignee"), jobPersonInclude("creator")],
  });

  res.status(201).json({
    success: true,
    message: "Task created successfully",
    data: createdTask,
  });
});

// List tasks
export const listTasks = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;
  const { status, priority, assigned_to_me, job_id, submission_id, business_partner_id } = req.query;

  const { page, limit, offset } = parsePaging(req.query, 20);

  // Build where conditions
  const whereConditions: Conditions = {};

  if (job_id || submission_id || business_partner_id) {
    // The to-dos of one job, submission or client are for everyone working on it.
    await assertMayUseTaskSubject(req);
    if (job_id) whereConditions.job_id = job_id;
    else if (submission_id) whereConditions.submission_id = submission_id;
    else whereConditions.business_partner_id = business_partner_id;
  } else if (assigned_to_me === "true") {
    whereConditions.assigned_to = userId;
  } else {
    whereConditions[Op.or] = [{ assigned_to: userId }, { created_by: userId }];
  }

  if (status) {
    whereConditions.status = status;
  }

  if (priority) {
    whereConditions.priority = priority;
  }

  const { rows: tasks, count: total } = await Task.findAndCountAll({
    where: whereConditions,
    include: [
      jobPersonInclude("assignee"),
      jobPersonInclude("creator"),
      {
        model: Job,
        as: "job",
        attributes: ["id", "job_id", "title"],
      },
      {
        model: Submission,
        as: "submission",
        attributes: ["id", "status"],
      },
      {
        model: BusinessPartner,
        as: "businessPartner",
        attributes: ["id", "business_partner_number", "name"],
      },
    ],
    order: [
      ["due_date", "ASC"],
      ["created_at", "DESC"],
    ],
    limit,
    offset,
  });

  res.json({
    success: true,
    data: {
      tasks,
      pagination: buildPagination(total, page, limit),
    },
  });
});

// Update a task's mutable fields (title, description, assignee, priority, due date, status)
export const updateTask = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { taskId } = req.params;

  const task = await Task.findByPk(taskId);
  if (!task) {
    throw createError("Task not found", 404);
  }

  const { title, description, assigned_to, priority, due_date, planned_completion_date, status } = req.body;

  await task.update({
    title: title !== undefined ? title : task.title,
    description: description !== undefined ? description : task.description,
    assigned_to: assigned_to !== undefined ? assigned_to : task.assigned_to,
    priority: priority !== undefined ? priority : task.priority,
    due_date: due_date !== undefined ? due_date : task.due_date,
    planned_completion_date:
      planned_completion_date !== undefined ? planned_completion_date : task.planned_completion_date,
    status: status !== undefined ? status : task.status,
    completed_at: status === "completed" ? new Date() : status !== undefined ? null : task.completed_at,
  });

  const updatedTask = await Task.findByPk(taskId, {
    include: [jobPersonInclude("assignee"), jobPersonInclude("creator")],
  });

  res.json({
    success: true,
    message: "Task updated successfully",
    data: updatedTask,
  });
});

// Delete a task
export const deleteTask = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { taskId } = req.params;

  const task = await Task.findByPk(taskId);
  if (!task) {
    throw createError("Task not found", 404);
  }

  await task.destroy();

  res.json({
    success: true,
    message: "Task deleted successfully",
  });
});

// Update task status
export const updateTaskStatus = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { taskId } = req.params;
  const { status } = req.body;

  const task = await Task.findByPk(taskId);
  if (!task) {
    throw createError("Task not found", 404);
  }

  const updatedTask = await task.update({ status });

  res.json({
    success: true,
    message: "Task status updated successfully",
    data: updatedTask,
  });
});
