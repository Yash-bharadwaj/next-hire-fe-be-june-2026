import { Response } from "express";
import { Op } from "sequelize";
import { User, Vendor, Job, Submission, Candidate, sequelize } from "../models";
import { deleteCandidateRecords } from "../services/candidateDeletion";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { AuthenticatedRequest } from "../middleware/auth";
import { logger } from "../utils/logger";
import { likeOp } from "../utils/searchOperators";
import { buildPagination, parseListQuery, parsePaging, searchAny } from "../utils/listQuery";
import { buildJobSearch, JOB_SEARCH_FIELDS } from "../utils/jobSearch";
import { countSubmissionsBy } from "../utils/submissionCounts";
import { vendorJobScope, isPastDeadline, knowsJob } from "../utils/jobPermissions";
import { assertUsableFileReference } from "../services/fileAccessService";
import type { Conditions } from "../types/records";
import type { SubmissionCreationAttributes } from "../models/Submission";

// Get vendor profile
export const getProfile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;

  const user = await User.findByPk(userId, {
    include: [
      {
        model: Vendor,
        as: "vendorProfile",
      },
    ],
  });

  if (!user || !user.vendorProfile) {
    throw createError("Vendor profile not found", 404);
  }

  res.json({
    success: true,
    data: {
      user: {
        id: user.id,
        email: user.email,
        status: user.status,
      },
      profile: user.vendorProfile,
    },
  });
});

// Update vendor profile
export const updateProfile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;
  const {
    company_name,
    company_website,
    contact_person_name,
    phone,
    address,
    city,
    state,
    country,
    specializations,
    years_in_business,
    bio,
  } = req.body;

  const vendor = await Vendor.findOne({ where: { user_id: userId } });
  if (!vendor) {
    throw createError("Vendor profile not found", 404);
  }

  const updatedVendor = await vendor.update({
    company_name,
    company_website,
    contact_person_name,
    phone,
    address,
    city,
    state,
    country,
    specializations,
    years_in_business,
    bio,
  });

  res.json({
    success: true,
    message: "Profile updated successfully",
    data: updatedVendor,
  });
});

// Get jobs available to vendors
export const getVendorJobs = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { page, limit, offset, order } = parseListQuery(req.query, { fields: JOB_SEARCH_FIELDS });
  const whereConditions = buildJobSearch(req.query, { scope: vendorJobScope() });

  const { rows: jobs, count: total } = await Job.findAndCountAll({
    where: whereConditions,
    order,
    limit,
    offset,
    attributes: [
      "id",
      "job_id",
      "title",
      "company_name",
      "location",
      "city",
      "state",
      "job_type",
      "salary_min",
      "salary_max",
      "salary_currency",
      "experience_min",
      "experience_max",
      "required_skills",
      "remote_work_allowed",
      "positions_available",
      "max_submissions_allowed",
      "priority",
      "application_deadline",
      "created_at",
    ],
  });

  // Get submission counts for each job (by this vendor)
  const userId = req.user?.userId;
  const jobIds = jobs.map((job) => job.id);
  const [totalByJob, mineByJob] = await Promise.all([
    countSubmissionsBy("job_id", jobIds),
    countSubmissionsBy("job_id", jobIds, { submitted_by: userId }),
  ]);
  const jobsWithSubmissionInfo = jobs.map((job) => ({
    ...job.toJSON(),
    total_submissions: totalByJob.get(job.id) ?? 0,
    vendor_submissions: mineByJob.get(job.id) ?? 0,
  }));

  res.json({
    success: true,
    data: {
      jobs: jobsWithSubmissionInfo,
      pagination: buildPagination(total, page, limit),
    },
  });
});

// Get job details (vendor view)
export const getJobDetails = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;
  const userId = req.user?.userId;

  const job = await Job.findByPk(jobId);

  if (!job || !knowsJob(job, req.user)) {
    throw createError("Job not found", 404);
  }

  if (job.status !== "active" || !job.vendor_eligible) {
    throw createError("Job is not available for vendors", 403);
  }

  // Check if application deadline has passed
  if (isPastDeadline(job.application_deadline)) {
    throw createError("Application deadline has passed", 403);
  }

  // Get vendor's submissions for this job
  const vendorSubmissions = await Submission.findAll({
    where: {
      job_id: jobId,
      submitted_by: userId,
    },
    include: [
      {
        model: Candidate,
        as: "candidate",
        attributes: ["id", "first_name", "last_name", "experience_years"],
      },
    ],
  });

  const totalSubmissions = await Submission.count({
    where: { job_id: jobId },
  });

  res.json({
    success: true,
    data: {
      job,
      vendor_submissions: vendorSubmissions,
      total_submissions: totalSubmissions,
      can_submit_more: !job.max_submissions_allowed || totalSubmissions < job.max_submissions_allowed,
    },
  });
});

// Submit a candidate to a job
export const submitCandidate = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;
  const userId = req.user?.userId;
  const { candidate_id, cover_letter, expected_salary, availability_date, notes } = req.body;

  // Check if job exists and is vendor-eligible
  const job = await Job.findByPk(jobId);
  if (!job || !knowsJob(job, req.user)) {
    throw createError("Job not found", 404);
  }

  if (job.status !== "active" || !job.vendor_eligible) {
    throw createError("Job is not accepting vendor submissions", 403);
  }

  // Check application deadline
  if (isPastDeadline(job.application_deadline)) {
    throw createError("Application deadline has passed", 403);
  }

  // Vendors can submit only the candidates they added themselves.
  const candidate = await Candidate.findOne({ where: { id: candidate_id, created_by: userId } });
  if (!candidate) {
    throw createError("Candidate not found", 404);
  }

  // Check if candidate has already been submitted to this job
  const existingSubmission = await Submission.findOne({
    where: {
      job_id: jobId,
      candidate_id: candidate_id,
    },
  });

  if (existingSubmission) {
    throw createError("This candidate has already been submitted to this job", 409);
  }

  // Check max submissions limit
  if (job.max_submissions_allowed) {
    const submissionCount = await Submission.count({
      where: { job_id: jobId },
    });

    if (submissionCount >= job.max_submissions_allowed) {
      throw createError("Maximum number of submissions reached for this job", 403);
    }
  }

  // Create submission
  const submissionData: SubmissionCreationAttributes = {
    job_id: jobId!,
    candidate_id: candidate_id,
    submitted_by: userId!,
    cover_letter,
    expected_salary,
    availability_date,
    notes,
  };

  if (candidate.resume_url) {
    submissionData.resume_url = candidate.resume_url;
  }

  const submission = await Submission.create(submissionData);

  logger.info(`Vendor ${userId} submitted candidate ${candidate_id} to job ${jobId}`);

  res.status(201).json({
    success: true,
    message: "Candidate submitted successfully",
    data: {
      submission_id: submission.id,
      status: submission.status,
      submitted_at: submission.submitted_at,
    },
  });
});

// Get vendor's submissions
export const getMySubmissions = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;
  const { status, job_id } = req.query;

  const { page, limit, offset } = parsePaging(req.query, 20);

  // Build where conditions
  const whereConditions: Conditions = {
    submitted_by: userId,
  };

  if (status) {
    whereConditions.status = status;
  }

  if (job_id) {
    whereConditions.job_id = job_id;
  }

  const { rows: submissions, count: total } = await Submission.findAndCountAll({
    where: whereConditions,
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
        ],
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: ["id", "first_name", "last_name", "experience_years", "skills"],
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
      pagination: buildPagination(total, page, limit),
    },
  });
});

// Get submission status/details
export const getSubmissionStatus = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { submissionId } = req.params;

  const submission = await Submission.findByPk(submissionId, {
    include: [
      {
        model: Job,
        as: "job",
        attributes: ["id", "job_id", "title", "company_name"],
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: ["id", "first_name", "last_name", "experience_years"],
      },
      {
        model: User,
        as: "reviewer",
        attributes: ["id", "email"],
      },
    ],
  });

  if (!submission) {
    throw createError("Submission not found", 404);
  }

  res.json({
    success: true,
    data: submission,
  });
});

// Create a candidate profile (for vendors to add candidates to their pool)
export const createCandidate = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const vendorUserId = req.user?.userId;
  if (!vendorUserId) {
    throw createError("Unable to identify vendor user", 401);
  }

  const {
    email,
    first_name,
    last_name,
    phone,
    location,
    current_salary,
    expected_salary,
    salary_currency,
    experience_years,
    resume_url,
    linkedin_url,
    portfolio_url,
    skills,
    bio,
  } = req.body;

  await assertUsableFileReference(req.user, resume_url);

  // Check if user with this email already exists
  const existingUser = await User.findOne({
    where: { email: email.toLowerCase() },
  });
  if (existingUser) {
    throw createError("A user with this email already exists", 409);
  }

  const { user, candidate } = await sequelize.transaction(async (transaction) => {
    // An account they can activate later: inactive, with a placeholder password.
    const user = await User.create(
      {
        email: email.toLowerCase(),
        password: "temp_password_" + Date.now(),
        role: "candidate",
        status: "inactive",
        email_verified: false,
      },
      { transaction },
    );
    const candidate = await Candidate.create(
      {
        user_id: user.id,
        created_by: vendorUserId,
        first_name,
        last_name,
        phone,
        location,
        current_salary,
        expected_salary,
        salary_currency,
        experience_years,
        resume_url,
        linkedin_url,
        portfolio_url,
        skills: skills || [],
        availability_status: "available",
        bio,
      },
      { transaction },
    );
    return { user, candidate };
  });

  logger.info(`Vendor ${req.user?.userId} created candidate profile for ${email}`);

  res.status(201).json({
    success: true,
    message: "Candidate profile created successfully",
    data: {
      candidate_id: candidate.id,
      user_id: user.id,
      email: user.email,
      profile: candidate,
    },
  });
});

// List vendor's candidate pool
export const getMyCandidates = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const vendorUserId = req.user?.userId;
  if (!vendorUserId) {
    throw createError("Unable to identify vendor user", 401);
  }

  const { search, skills, experience_min, experience_max, availability_status } = req.query;

  const { page, limit, offset } = parsePaging(req.query, 20);

  // Build where conditions for candidates created by this vendor
  // Note: In a real system, you'd need to track which vendor created which candidate
  // For now, we'll show all candidates (this would need to be refined)
  const conditions: Conditions[] = [];
  const whereConditions: Conditions = {
    created_by: vendorUserId,
    [Op.and]: conditions,
  };

  if (search) {
    conditions.push(searchAny(search, ["first_name", "last_name", "location", "user.email"]));
  }

  if (skills) {
    const skillsArray = (Array.isArray(skills) ? skills : String(skills).split(","))
      .map((skill) => String(skill).trim())
      .filter(Boolean);
    conditions.push({
      [Op.or]: skillsArray.map((skill) => ({ skills: { [likeOp]: `%${skill}%` } })),
    });
  }

  if (experience_min || experience_max) {
    whereConditions.experience_years = {
      ...(experience_min ? { [Op.gte]: Number(experience_min) } : {}),
      ...(experience_max ? { [Op.lte]: Number(experience_max) } : {}),
    };
  }

  if (availability_status) {
    whereConditions.availability_status = availability_status;
  }

  const { rows: candidates, count: total } = await Candidate.findAndCountAll({
    where: whereConditions,
    include: [
      {
        model: User,
        as: "user",
        attributes: ["id", "email", "status"],
      },
    ],
    order: [["created_at", "DESC"]],
    limit,
    offset,
  });

  res.json({
    success: true,
    data: {
      candidates,
      pagination: buildPagination(total, page, limit),
    },
  });
});

// Update a candidate in the vendor's pool
export const updateCandidate = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { candidateId } = req.params;

  const candidate = await Candidate.findByPk(candidateId);
  if (!candidate) {
    throw createError("Candidate not found", 404);
  }

  const {
    first_name,
    last_name,
    phone,
    location,
    current_salary,
    expected_salary,
    salary_currency,
    experience_years,
    resume_url,
    linkedin_url,
    portfolio_url,
    skills,
    bio,
    availability_status,
  } = req.body;

  await assertUsableFileReference(req.user, resume_url);

  const updates: Record<string, unknown> = {
    first_name,
    last_name,
    phone,
    location,
    current_salary,
    expected_salary,
    salary_currency,
    experience_years,
    resume_url,
    linkedin_url,
    portfolio_url,
    skills,
    bio,
    availability_status,
  };

  Object.keys(updates).forEach((key) => {
    if (updates[key] === undefined) {
      delete updates[key];
    }
  });

  await candidate.update(updates);

  const updatedCandidate = await Candidate.findByPk(candidate.id, {
    include: [
      {
        model: User,
        as: "user",
        attributes: ["id", "email", "status"],
      },
    ],
  });

  logger.info(`Vendor ${req.user?.userId} updated candidate ${candidate.id}`);

  res.json({
    success: true,
    message: "Candidate updated successfully",
    data: updatedCandidate,
  });
});

// Remove a candidate from the vendor's pool
export const deleteCandidate = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { candidateId } = req.params;

  const candidate = await Candidate.findByPk(candidateId);
  if (!candidate) {
    throw createError("Candidate not found", 404);
  }

  await deleteCandidateRecords(candidate);

  logger.info(`Vendor ${req.user?.userId} deleted candidate ${candidateId}`);

  res.json({
    success: true,
    message: "Candidate removed from your pool",
  });
});
