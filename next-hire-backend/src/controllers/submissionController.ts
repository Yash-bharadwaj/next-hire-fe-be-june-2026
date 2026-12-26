import { Response } from "express";
import { Model, Op, col, fn } from "sequelize";
import { Submission, Job, Candidate, User, Recruiter, Vendor, Interview } from "../models";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { AuthRequest } from "../middleware/auth";
import { RULES } from "../access/rules";
import { awaitingReviewScope, jobStaffScope, isPastDeadline, knowsJob } from "../utils/jobPermissions";
import { assertUsableFileReference } from "../services/fileAccessService";
import { withSubmissionStatus } from "../services/statusChanges";
import { buildPagination, parsePaging, searchAny } from "../utils/listQuery";
import type { Conditions, IncludeOptions, CountRow } from "../types/records";

// Apply to job (candidates and vendors)
export const createSubmission = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;
  const userRole = req.user?.role;

  if (!["candidate", "vendor"].includes(userRole!)) {
    throw createError("Only candidates and vendors can submit applications", 403);
  }

  const {
    job_id,
    candidate_id: providedCandidateId,
    cover_letter,
    resume_url,
    expected_salary,
    availability_date,
  } = req.body;

  await assertUsableFileReference(req.user, resume_url);

  // Verify job exists and is active
  const job = await Job.findByPk(job_id);
  if (!job || !knowsJob(job, req.user)) {
    throw createError("Job not found", 404);
  }

  if (job.status !== "active") {
    throw createError("Job is not accepting applications", 400);
  }

  // Check application deadline
  if (isPastDeadline(job.application_deadline)) {
    throw createError("Application deadline has passed", 400);
  }

  // For vendors, check if job is vendor-eligible
  if (userRole === "vendor" && !job.vendor_eligible) {
    throw createError("This job is not open to vendor submissions", 403);
  }

  // Get candidate ID based on user role
  let candidate_id: string;
  let candidate: Candidate | null;

  if (userRole === "candidate") {
    // For candidates, find their own candidate profile
    candidate = await Candidate.findOne({ where: { user_id: userId } });
    if (!candidate) {
      throw createError("Candidate profile not found", 404);
    }
    candidate_id = candidate.id;
  } else if (userRole === "vendor") {
    // For vendors, use the provided candidate_id
    if (!providedCandidateId) {
      throw createError("Valid candidate ID is required", 400);
    }
    candidate = await Candidate.findOne({ where: { id: providedCandidateId, created_by: userId } });
    if (!candidate) {
      throw createError("Candidate not found", 404);
    }
    candidate_id = providedCandidateId;
  } else {
    throw createError("Invalid user role for submission", 403);
  }

  // Check if already applied
  const existingSubmission = await Submission.findOne({
    where: {
      job_id,
      candidate_id,
    },
  });

  if (existingSubmission) {
    throw createError("You have already applied to this job", 400);
  }

  // Check max submissions limit
  if (job.max_submissions_allowed) {
    const submissionCount = await Submission.count({
      where: { job_id },
    });

    if (submissionCount >= job.max_submissions_allowed) {
      throw createError("Maximum number of applications reached for this job", 400);
    }
  }

  // Create submission
  const submission = await Submission.create({
    job_id,
    candidate_id,
    submitted_by: userId!,
    status: "submitted",
    cover_letter,
    resume_url,
    expected_salary: expected_salary ? parseFloat(expected_salary) : undefined,
    availability_date: availability_date ? new Date(availability_date) : undefined,
    submitted_at: new Date(),
  });

  // Fetch created submission with associations
  const createdSubmission = await Submission.findByPk(submission.id, {
    include: [
      {
        model: Job,
        as: "job",
        attributes: ["id", "job_id", "title", "company_name", "location"],
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: ["id", "first_name", "last_name", "phone"],
      },
      {
        model: User,
        as: "submitter",
        attributes: ["id", "email", "role"],
      },
    ],
  });

  res.status(201).json({
    success: true,
    data: { submission: createdSubmission },
    message: "Application submitted successfully",
  });
});

// Get submissions for a candidate (their applications)
export const getCandidateSubmissions = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;

  // Find candidate profile
  const candidate = await Candidate.findOne({ where: { user_id: userId } });
  if (!candidate) {
    throw createError("Candidate profile not found", 404);
  }

  const { status, search } = req.query;

  const { page, limit, offset } = parsePaging(req.query, 10);

  const conditions: Conditions[] = [{ candidate_id: candidate.id }];
  if (status) conditions.push({ status });
  if (search) conditions.push(searchAny(search, ["job.title", "job.company_name"]));

  const { count, rows: submissions } = await Submission.findAndCountAll({
    where: { [Op.and]: conditions },
    subQuery: false,
    include: [
      {
        model: Job,
        as: "job",
        attributes: [
          "id",
          "job_id",
          "title",
          "company_name",
          "location",
          "job_type",
          "salary_min",
          "salary_max",
          "salary_currency",
          "status",
        ],
      },
    ],
    order: [["submitted_at", "DESC"]],
    limit,
    offset,
  });

  // Attach latest scheduled interview (if any) to each submission for candidate visibility
  const submissionIds = submissions.map((s) => s.id);
  if (submissionIds.length > 0) {
    const interviews = await Interview.findAll({
      where: {
        submission_id: submissionIds,
        status: "scheduled",
      },
      order: [["scheduled_at", "DESC"]],
    });
    const latestBySubmission = new Map<string, Interview>();
    interviews.forEach((iv: Interview) => {
      if (!latestBySubmission.has(iv.submission_id)) {
        latestBySubmission.set(iv.submission_id, iv);
      }
    });
    submissions.forEach((s) => {
      const iv = latestBySubmission.get(s.id);
      if (iv) {
        (s as Model).setDataValue("latestInterview", {
          id: iv.id,
          scheduled_at: iv.scheduled_at,
          meeting_link: iv.meeting_link,
          interview_type: iv.interview_type,
          duration_minutes: iv.duration_minutes,
        });
      }
    });
  }

  res.json({
    success: true,
    data: {
      submissions,
      pagination: buildPagination(count, page, limit),
    },
  });
});

// Get submissions for a vendor (their submissions)
export const getVendorSubmissions = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;

  const { status, job_id, search } = req.query;

  const { page, limit, offset } = parsePaging(req.query, 10);

  const conditions: Conditions[] = [{ submitted_by: userId }];
  if (status) conditions.push({ status });
  if (job_id) conditions.push({ job_id });
  if (search) {
    conditions.push(
      searchAny(search, ["job.title", "job.company_name", "candidate.first_name", "candidate.last_name"]),
    );
  }

  const { count, rows: submissions } = await Submission.findAndCountAll({
    where: { [Op.and]: conditions },
    subQuery: false,
    include: [
      {
        model: Job,
        as: "job",
        attributes: [
          "id",
          "job_id",
          "title",
          "company_name",
          "location",
          "job_type",
          "salary_min",
          "salary_max",
          "salary_currency",
          "status",
        ],
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: ["id", "first_name", "last_name", "phone"],
      },
    ],
    order: [["submitted_at", "DESC"]],
    limit,
    offset,
  });

  res.json({
    success: true,
    data: {
      submissions,
      pagination: buildPagination(count, page, limit),
    },
  });
});

// Get submissions across every job the recruiter is staffed on (or a single
// job via job_id) - powers the top-level Submissions page, which shows
// everything by default instead of requiring a job to be picked first.
export const getAllSubmissions = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { status, search, job_id, company_name, awaiting_review } = req.query;
  const { page, limit, offset } = parsePaging(req.query, 20);
  const statusScope: Conditions = awaiting_review === "true" ? awaitingReviewScope() : status ? { status } : {};

  if (job_id) {
    await RULES["job.manage"].assertAllowed(req.user!, String(job_id));
  }

  const whereConditions: Conditions = job_id ? { job_id, ...statusScope } : { ...statusScope };
  if (company_name) {
    whereConditions["$job.company_name$"] = company_name;
  }
  if (search) {
    whereConditions[Op.and] = [
      searchAny(search, [
        "job.title",
        "job.company_name",
        "candidate.first_name",
        "candidate.last_name",
        "candidate.user.email",
      ]),
    ];
  }

  const { count, rows: submissions } = await Submission.findAndCountAll({
    where: whereConditions,
    subQuery: false,
    distinct: true,
    include: [
      {
        model: Job,
        as: "job",
        attributes: ["id", "job_id", "title", "company_name", "status", "salary_currency"],
        where: jobStaffScope(req.user!),
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: ["id", "first_name", "last_name", "phone", "location", "experience_years"],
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
        attributes: ["id", "email", "role"],
      },
    ],
    order: [["submitted_at", "DESC"]],
    limit,
    offset,
  });

  // The page groups submissions under their job. A job's submissions can span
  // several pages, so its totals are counted here rather than from the rows.
  const jobIds = [...new Set(submissions.map((submission) => submission.job_id))];
  const countRows = (jobIds.length
    ? await Submission.findAll({
        attributes: ["job_id", "status", [fn("COUNT", col("id")), "count"]],
        where: { job_id: { [Op.in]: jobIds }, ...statusScope },
        group: ["job_id", "status"],
        raw: true,
      })
    : []) as unknown as CountRow<"job_id" | "status">[];
  const statusCountsByJob: Record<string, Record<string, number>> = {};
  countRows.forEach((row) => {
    (statusCountsByJob[row.job_id] ??= {})[row.status] = Number(row.count);
  });

  res.json({
    success: true,
    data: {
      submissions,
      statusCountsByJob,
      pagination: buildPagination(count, page, limit),
    },
  });
});

// Totals for the Submissions page cards and its company filter, over every
// submission the recruiter can see rather than the page on screen.
export const getSubmissionStats = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;

  const { company_name } = req.query;
  const isRecruiter = req.user?.role === "recruiter";

  // Recruiters see their jobs' submissions, candidates and vendors their own.
  let where: Conditions = {};
  if (req.user?.role === "candidate") {
    const candidate = await Candidate.findOne({ where: { user_id: userId }, attributes: ["id"] });
    if (!candidate) throw createError("Candidate profile not found", 404);
    where = { candidate_id: candidate.id };
  } else if (!isRecruiter) {
    where = { submitted_by: userId };
  }

  const jobConditions = [
    ...(isRecruiter ? [jobStaffScope(req.user!)] : []),
    ...(company_name ? [{ company_name }] : []),
  ];
  const scopedJob = {
    model: Job,
    as: "job",
    attributes: [],
    required: true,
    where: { [Op.and]: jobConditions },
  };

  const [statusRows, jobCount, companyRows] = await Promise.all([
    Submission.findAll({
      attributes: ["status", [fn("COUNT", col("Submission.id")), "count"]],
      where,
      include: [scopedJob],
      group: ["Submission.status"],
      raw: true,
    }),
    Submission.count({ distinct: true, col: "job_id", where, include: [scopedJob] }),
    !isRecruiter
      ? []
      : Job.findAll({
          where: jobStaffScope(req.user!),
          attributes: [[fn("DISTINCT", col("company_name")), "company_name"]],
          order: [["company_name", "ASC"]],
          raw: true,
        }),
  ]);

  const byStatus: Record<string, number> = Object.fromEntries(
    (statusRows as unknown as CountRow<"status">[]).map((row) => [row.status, Number(row.count)]),
  );

  res.json({
    success: true,
    data: {
      total: Object.values(byStatus).reduce((sum, count) => sum + count, 0),
      jobCount,
      byStatus,
      companies: companyRows.map((row) => row.company_name).filter(Boolean),
    },
  });
});

// Get submissions for a job (recruiters)
export const getJobSubmissions = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { jobId } = req.params;

  // Verify job exists
  const job = await Job.findByPk(jobId);
  if (!job) {
    throw createError("Job not found", 404);
  }

  const { status, search } = req.query;

  const { page, limit, offset } = parsePaging(req.query, 10);

  const whereConditions: Conditions = {
    job_id: jobId,
  };

  if (status) {
    whereConditions.status = status;
  }

  const includeConditions: IncludeOptions[] = [
    {
      model: Job,
      as: "job",
      attributes: ["id", "job_id", "title", "company_name"],
    },
    {
      model: Candidate,
      as: "candidate",
      attributes: ["id", "first_name", "last_name", "phone", "location", "experience_years"],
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
      attributes: ["id", "email", "role"],
      include: [
        {
          model: Vendor,
          as: "vendorProfile",
          attributes: ["company_name", "contact_person_name"],
          required: false,
        },
      ],
    },
  ];

  // Add search functionality
  if (search) {
    Object.assign(
      whereConditions,
      searchAny(search, ["candidate.first_name", "candidate.last_name", "candidate.user.email"]),
    );
  }

  const { count, rows: submissions } = await Submission.findAndCountAll({
    where: whereConditions,
    include: includeConditions,
    subQuery: false,
    distinct: true,
    order: [["submitted_at", "DESC"]],
    limit,
    offset,
  });

  res.json({
    success: true,
    data: {
      submissions,
      job,
      pagination: buildPagination(count, page, limit),
    },
  });
});

// Get single submission details
export const getSubmissionById = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  const submission = await Submission.findByPk(id, {
    include: [
      {
        model: Job,
        as: "job",
        attributes: [
          "id",
          "job_id",
          "title",
          "description",
          "company_name",
          "location",
          "job_type",
          "salary_min",
          "salary_max",
          "salary_currency",
          "bill_rate_min",
          "bill_rate_max",
          "required_skills",
          "preferred_skills",
          "created_by",
          "assigned_to",
          "primary_recruiter_id",
          "account_manager_id",
        ],
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: [
          "id",
          "first_name",
          "last_name",
          "phone",
          "location",
          "current_salary",
          "expected_salary",
          "salary_currency",
          "experience_years",
          "skills",
          "resume_url",
          "linkedin_url",
          "portfolio_url",
          "bio",
        ],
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
        attributes: ["id", "email", "role"],
        include: [
          {
            model: Vendor,
            as: "vendorProfile",
            attributes: ["company_name", "contact_person_name"],
            required: false,
          },
        ],
      },
      {
        model: User,
        as: "reviewer",
        attributes: ["id", "email"],
        required: false,
        include: [
          {
            model: Recruiter,
            as: "recruiterProfile",
            attributes: ["first_name", "last_name"],
            required: false,
          },
        ],
      },
    ],
  });

  if (!submission) {
    throw createError("Submission not found", 404);
  }

  // Without the notes, which are for the interviewers.
  const interviews = await Interview.findAll({
    where: { submission_id: submission.id },
    attributes: [
      "id",
      "interview_type",
      "scheduled_at",
      "duration_minutes",
      "status",
      "location",
      "meeting_link",
      "created_at",
    ],
    order: [["scheduled_at", "ASC"]],
  });

  res.json({
    success: true,
    data: { submission: { ...submission.toJSON(), interviews } },
  });
});

// Update submission status (recruiters only)
export const updateSubmissionStatus = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.userId;

  const { status, notes } = req.body;

  const submission = await Submission.findByPk(id, {
    include: [
      {
        model: Job,
        as: "job",
        attributes: ["id", "created_by", "assigned_to", "primary_recruiter_id", "account_manager_id"],
      },
    ],
  });

  if (!submission) {
    throw createError("Submission not found", 404);
  }

  // Validate status transitions
  const validTransitions: Record<string, string[]> = {
    submitted: ["under_review", "rejected"],
    under_review: ["shortlisted", "rejected"],
    shortlisted: ["interview_scheduled", "rejected"],
    interview_scheduled: ["interviewed", "rejected"],
    interviewed: ["offered", "rejected"],
    offered: ["hired", "rejected"],
    hired: [], // Final state
    rejected: [], // Final state
  };

  const currentStatus = submission.status;
  if (!validTransitions[currentStatus]?.includes(status)) {
    throw createError("This application can't move to that status from where it is now", 400);
  }

  await submission.update(withSubmissionStatus(submission, status, userId!, notes));

  // Fetch updated submission with associations
  const updatedSubmission = await Submission.findByPk(submission.id, {
    include: [
      {
        model: Job,
        as: "job",
        attributes: ["id", "job_id", "title", "company_name"],
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: ["id", "first_name", "last_name"],
      },
    ],
  });

  res.json({
    success: true,
    data: { submission: updatedSubmission },
    message: "Submission status updated successfully",
  });
});

// Withdraw application (candidates only)
export const withdrawSubmission = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  const submission = await Submission.findByPk(id);
  if (!submission) {
    throw createError("Submission not found", 404);
  }

  // Check if withdrawal is allowed
  if (["hired", "rejected"].includes(submission.status)) {
    throw createError("Cannot withdraw application in current status", 400);
  }

  await submission.update({
    status: "rejected",
    status_history: withSubmissionStatus(submission, "rejected", req.user!.userId, "Withdrawn by the candidate")
      .status_history,
    notes: (submission.notes || "") + "\n[WITHDRAWN BY CANDIDATE]",
  });

  res.json({
    success: true,
    message: "Application withdrawn successfully",
  });
});
