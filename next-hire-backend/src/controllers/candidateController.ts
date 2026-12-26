import { Response } from "express";
import { Op, UniqueConstraintError } from "sequelize";
import {
  User,
  Candidate,
  Job,
  Submission,
  Interview,
  Experience,
  Education,
  CandidateSkill,
  Placement,
  SavedJob,
  Task,
} from "../models";
import * as resumeService from "../services/resumeService";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { AuthenticatedRequest } from "../middleware/auth";
import { logger } from "../utils/logger";
import { buildPagination, parseListQuery, parsePaging } from "../utils/listQuery";
import { asksForSkill, buildJobSearch, JOB_SEARCH_FIELDS } from "../utils/jobSearch";
import { openJobScope, isPastDeadline, knowsJob } from "../utils/jobPermissions";
import { JOB_LIST_ATTRIBUTES } from "../utils/listAttributes";
import { withSubmissionCounts } from "../utils/submissionCounts";
import { assertUsableFileReference } from "../services/fileAccessService";
import type { Conditions } from "../types/records";
import type { SubmissionCreationAttributes } from "../models/Submission";

// Get candidate profile
export const getProfile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;

  const user = await User.findByPk(userId, {
    include: [
      {
        model: Candidate,
        as: "candidateProfile",
        include: [
          {
            model: Experience,
            as: "experiences",
            order: [["start_date", "DESC"]],
          },
          {
            model: Education,
            as: "education",
            order: [["start_date", "DESC"]],
          },
          {
            model: CandidateSkill,
            as: "candidateSkills",
            order: [
              ["is_primary", "DESC"],
              ["category", "ASC"],
              ["skill_name", "ASC"],
            ],
          },
        ],
      },
    ],
  });

  if (!user || !user.candidateProfile) {
    throw createError("Candidate profile not found", 404);
  }

  res.json({
    success: true,
    data: {
      user: {
        id: user.id,
        email: user.email,
        status: user.status,
        email_verified: user.email_verified,
      },
      profile: user.candidateProfile,
    },
  });
});

// Update candidate profile
export const updateProfile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;
  const {
    first_name,
    last_name,
    phone,
    location,
    current_salary,
    expected_salary,
    salary_currency,
    experience_years,
    linkedin_url,
    portfolio_url,
    skills,
    availability_status,
    preferred_job_types,
    preferred_locations,
    bio,
  } = req.body;

  const candidate = await Candidate.findOne({ where: { user_id: userId } });
  if (!candidate) {
    throw createError("Candidate profile not found", 404);
  }

  const updatedCandidate = await candidate.update({
    first_name,
    last_name,
    phone,
    location,
    current_salary,
    expected_salary,
    salary_currency,
    experience_years,
    linkedin_url,
    portfolio_url,
    skills,
    availability_status,
    preferred_job_types,
    preferred_locations,
    bio,
  });

  res.json({
    success: true,
    message: "Profile updated successfully",
    data: updatedCandidate,
  });
});

/** The skills on a candidate's profile, from both places they can be entered. */
const skillsOf = async (candidate: Candidate) => {
  const listed = await CandidateSkill.findAll({ where: { candidate_id: candidate.id }, attributes: ["skill_name"] });
  return [...new Set([...(candidate.skills ?? []), ...listed.map((skill) => skill.skill_name)])];
};

const MAX_MATCHED_SKILLS = 20;

// Jobs with what this candidate did with each: saved it, or applied already.
// ?saved=true lists only the saved ones, ?for_me=true the jobs that ask for one
// of their skills and that they haven't applied to.
export const browseJobs = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.userId;
  const { page, limit, offset, order } = parseListQuery(req.query, { fields: JOB_SEARCH_FIELDS });
  const candidate = await Candidate.findOne({ where: { user_id: userId } });
  if (!candidate) throw createError("Candidate profile not found", 404);

  const [saved, applied] = await Promise.all([
    SavedJob.findAll({ where: { user_id: userId }, attributes: ["job_id"] }),
    Submission.findAll({ where: { candidate_id: candidate.id }, attributes: ["job_id"] }),
  ]);
  const savedIds = new Set(saved.map((entry) => entry.job_id));
  const appliedIds = new Set(applied.map((entry) => entry.job_id));

  const forMe = req.query.for_me === "true";
  const mySkills = forMe ? (await skillsOf(candidate)).slice(0, MAX_MATCHED_SKILLS) : [];
  const conditions: Conditions[] = [buildJobSearch(req.query)];
  if (req.query.saved === "true") conditions.push({ id: { [Op.in]: [...savedIds] } });
  // Without skills there is nothing to match, so the page asks for them instead of listing every job.
  const needsSkills = forMe && mySkills.length === 0;
  if (forMe) conditions.push({ id: needsSkills ? null : { [Op.notIn]: [...appliedIds] } });
  if (mySkills.length) conditions.push(asksForSkill(mySkills));

  const { rows: jobs, count: total } = await Job.findAndCountAll({
    where: { [Op.and]: conditions },
    order,
    limit,
    offset,
    attributes: JOB_LIST_ATTRIBUTES,
  });

  res.json({
    success: true,
    data: {
      jobs: (await withSubmissionCounts(jobs)).map((job) => ({
        ...job,
        is_saved: savedIds.has(job.id),
        has_applied: appliedIds.has(job.id),
      })),
      pagination: buildPagination(total, page, limit),
      needs_skills: needsSkills,
    },
  });
});

export const saveJob = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;
  if (!(await Job.count({ where: { id: jobId, ...openJobScope() } }))) throw createError("Job not found", 404);
  const entry = { user_id: req.user!.userId, job_id: jobId };
  await SavedJob.findOrCreate({ where: entry, defaults: entry });
  res.json({ success: true, message: "Job saved" });
});

export const unsaveJob = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  await SavedJob.destroy({ where: { user_id: req.user!.userId, job_id: req.params.jobId } });
  res.json({ success: true, message: "Job removed from saved jobs" });
});

// Get job details
export const getJobDetails = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;
  const userId = req.user?.userId;

  const job = await Job.findByPk(jobId, {
    include: [
      {
        model: User,
        as: "creator",
        attributes: ["id", "email"],
      },
    ],
  });

  if (!job || !knowsJob(job, req.user)) {
    throw createError("Job not found", 404);
  }

  if (job.status !== "active") {
    throw createError("Job is not available", 403);
  }

  // Check if candidate has already applied
  const candidate = await Candidate.findOne({ where: { user_id: userId } });
  let hasApplied = false;

  if (candidate) {
    const existingSubmission = await Submission.findOne({
      where: {
        job_id: jobId,
        candidate_id: candidate.id,
      },
    });
    hasApplied = !!existingSubmission;
  }

  res.json({
    success: true,
    data: {
      job,
      has_applied: hasApplied,
    },
  });
});

// Apply to a job
export const applyToJob = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { jobId } = req.params;
  const userId = req.user?.userId;
  const { cover_letter, expected_salary, availability_date } = req.body;

  if (!jobId) {
    throw createError("Job ID is required", 400);
  }

  if (!userId) {
    throw createError("User authentication required", 401);
  }

  // Get candidate profile
  const candidate = await Candidate.findOne({ where: { user_id: userId } });
  if (!candidate) {
    throw createError("Candidate profile not found", 404);
  }

  // Check if job exists and is active
  const job = await Job.findByPk(jobId);
  if (!job || !knowsJob(job, req.user)) {
    throw createError("Job not found", 404);
  }

  if (job.status !== "active") {
    throw createError("Job is not accepting applications", 403);
  }

  // Check application deadline
  if (isPastDeadline(job.application_deadline)) {
    throw createError("Application deadline has passed", 403);
  }

  // Check if already applied
  const existingSubmission = await Submission.findOne({
    where: {
      job_id: jobId,
      candidate_id: candidate.id,
    },
  });

  if (existingSubmission) {
    // Idempotent response instead of error
    return res.status(200).json({
      success: true,
      message: "You have already applied to this job",
      data: {
        submission_id: existingSubmission.id,
        status: existingSubmission.status,
        submitted_at: existingSubmission.submitted_at,
      },
    });
  }

  // Check max submissions limit
  if (job.max_submissions_allowed) {
    const submissionCount = await Submission.count({
      where: { job_id: jobId },
    });

    if (submissionCount >= job.max_submissions_allowed) {
      throw createError("Maximum number of applications reached for this job", 403);
    }
  }

  // Create submission
  const submissionData: SubmissionCreationAttributes = {
    job_id: jobId,
    candidate_id: candidate.id,
    submitted_by: userId!,
    cover_letter,
    expected_salary,
    availability_date,
  };

  if (candidate.resume_url) {
    submissionData.resume_url = candidate.resume_url;
  }

  let submission;
  try {
    submission = await Submission.create(submissionData);
  } catch (err) {
    // If the unique constraint somehow trips, treat as duplicate in an idempotent way
    if (err instanceof UniqueConstraintError) {
      logger.warn(
        `Unique constraint hit while applying to job ${jobId} for candidate ${candidate.id}, treating as already applied`,
      );

      const duplicate = await Submission.findOne({
        where: {
          job_id: jobId,
          candidate_id: candidate.id,
        },
      });

      if (duplicate) {
        return res.status(200).json({
          success: true,
          message: "You have already applied to this job",
          data: {
            submission_id: duplicate.id,
            status: duplicate.status,
            submitted_at: duplicate.submitted_at,
          },
        });
      }

      // If we can't find the duplicate for some reason, fall back to a generic idempotent response
      return res.status(200).json({
        success: true,
        message: "You have already applied to this job",
      });
    }
    throw err;
  }

  logger.info(`Candidate ${candidate.id} applied to job ${jobId}`);

  res.status(201).json({
    success: true,
    message: "Application submitted successfully",
    data: {
      submission_id: submission.id,
      status: submission.status,
      submitted_at: submission.submitted_at,
    },
  });
});

// Get candidate's submissions/applications
export const getMySubmissions = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;
  const { status } = req.query;

  const { page, limit, offset } = parsePaging(req.query, 20);

  // Get candidate
  const candidate = await Candidate.findOne({ where: { user_id: userId } });
  if (!candidate) {
    throw createError("Candidate profile not found", 404);
  }

  // Build where conditions
  const whereConditions: Conditions = {
    candidate_id: candidate.id,
  };

  if (status) {
    whereConditions.status = status;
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

// Get upcoming interviews
export const getUpcomingInterviews = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;

  // Get candidate
  const candidate = await Candidate.findOne({ where: { user_id: userId } });
  if (!candidate) {
    throw createError("Candidate profile not found", 404);
  }

  const interviews = await Interview.findAll({
    include: [
      {
        model: Submission,
        as: "submission",
        where: { candidate_id: candidate.id },
        include: [
          {
            model: Job,
            as: "job",
            attributes: ["id", "job_id", "title", "company_name"],
          },
        ],
      },
      {
        model: User,
        as: "interviewer",
        attributes: ["id", "email"],
      },
    ],
    where: {
      scheduled_at: { [Op.gte]: new Date() },
      status: "scheduled",
    },
    order: [["scheduled_at", "ASC"]],
  });

  res.json({
    success: true,
    data: { interviews },
  });
});

// Onboarding tasks for hired candidates
export const getOnboardingTasks = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;

  const candidate = await Candidate.findOne({ where: { user_id: userId } });
  if (!candidate) {
    throw createError("Candidate profile not found", 404);
  }

  // Placements for the candidate (active or onboarding)
  const placements = await Placement.findAll({
    where: { candidate_id: candidate.id },
    include: [{ model: Job, as: "job", attributes: ["id", "title", "company_name"] }],
    order: [["created_at", "DESC"]],
  });

  // Tasks assigned to this user that are linked to a job/submission (lightweight onboarding checklist)
  const tasks = await Task.findAll({
    where: {
      assigned_to: userId,
      status: { [Op.ne]: "completed" },
    },
    order: [["due_date", "ASC"]],
  });

  res.json({
    success: true,
    data: {
      placements,
      tasks,
    },
  });
});

/** The signed-in person's own candidate profile. */
const requireOwnProfile = async (req: AuthenticatedRequest): Promise<Candidate> => {
  const candidate = await Candidate.findOne({ where: { user_id: req.user?.userId } });
  if (!candidate) throw createError("Candidate profile not found", 404);
  return candidate;
};

// Get all resumes for the logged-in candidate
export const getResumes = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const candidate = await requireOwnProfile(req);
  await resumeService.migrateLegacyResume(candidate);
  res.json({ success: true, data: { resumes: await resumeService.listResumes(candidate) } });
});

// Set a resume as the candidate's primary resume
export const setPrimaryResume = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const candidate = await requireOwnProfile(req);
  await resumeService.setPrimaryResume(candidate, req.params.id);
  res.json({
    success: true,
    message: "Primary resume updated successfully",
    data: { resumes: await resumeService.listResumes(candidate) },
  });
});

// Delete a resume
export const deleteResume = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const candidate = await requireOwnProfile(req);
  await resumeService.deleteResume(candidate, req.params.id);
  res.json({
    success: true,
    message: "Resume deleted successfully",
    data: { resumes: await resumeService.listResumes(candidate) },
  });
});

// Upload resume (placeholder - would integrate with file upload service)
export const uploadResume = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId;
  const { resume_url } = req.body; // In real implementation, this would come from file upload

  if (!resume_url) {
    throw createError("Resume URL is required", 400);
  }
  await assertUsableFileReference(req.user, resume_url);

  const candidate = await Candidate.findOne({ where: { user_id: userId } });
  if (!candidate) {
    throw createError("Candidate profile not found", 404);
  }

  await candidate.update({ resume_url });

  res.json({
    success: true,
    message: "Resume uploaded successfully",
    data: { resume_url },
  });
});

// Upload resume file (actual file upload via multipart/form-data)
export const uploadResumeFile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  if (!req.file) {
    throw createError("Resume file is required", 400);
  }
  const candidate = await requireOwnProfile(req);
  const resume_url = await resumeService.addResume(candidate, req.file);
  res.json({
    success: true,
    message: "Resume uploaded successfully",
    data: { resume_url, resumes: await resumeService.listResumes(candidate) },
  });
});
