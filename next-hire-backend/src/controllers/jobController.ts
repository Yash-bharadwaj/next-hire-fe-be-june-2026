import { DEFAULT_COUNTRY } from "../utils/country";
import { Response } from "express";
import fs from "fs/promises";
import { Job, User, Recruiter, Submission } from "../models";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { AuthRequest } from "../middleware/auth";
import { logger } from "../utils/logger";
import {
  extractText,
  getEmbedding,
  parseJobDescription,
  parseJobSearchQuery,
  ParsedJobDescription,
  UnreadableFileError,
  AIParsingError,
} from "../services/aiParsingService";
import { persistEmbedding } from "../services/embeddingService";
import { deleteStoredDocument, uploadDocument } from "../services/storageService";
import { buildPagination, parseListQuery, parsePaging } from "../utils/listQuery";
import { buildJobSearch, JOB_SEARCH_FIELDS } from "../utils/jobSearch";
import { runInBackground } from "../utils/background";
import { JOB_LIST_ATTRIBUTES } from "../utils/listAttributes";
import { withSubmissionCounts } from "../utils/submissionCounts";
import { assertMayAssignJob } from "../utils/jobPermissions";

// Words that describe the search itself rather than the job. "remote" is
// already applied as a structured filter.
const GENERIC_JOB_SEARCH_WORDS = new Set([
  "job",
  "jobs",
  "role",
  "roles",
  "position",
  "positions",
  "opening",
  "openings",
  "vacancy",
  "vacancies",
  "opportunity",
  "opportunities",
  "work",
  "remote",
]);

// Split AI-extracted keywords into distinct single words, dropping generic
// ones. Splitting on punctuation also strips LIKE wildcards (% and _).
const toJobSearchTerms = (keywords: string[]): string[] =>
  Array.from(new Set(keywords.flatMap((k) => k.toLowerCase().split(/[^\p{L}\p{N}+#.]+/u))))
    .map((word) => word.replace(/\.+$/, ""))
    .filter((word) => word.length > 1 && !GENERIC_JOB_SEARCH_WORDS.has(word));

const jobSearchListIncludes = [
  {
    model: User,
    as: "creator",
    attributes: ["id", "email"],
    include: [
      {
        model: Recruiter,
        as: "recruiterProfile",
        attributes: ["first_name", "last_name", "company_name"],
      },
    ],
  },
];

// Get all jobs with filters (for candidates and public view)
export const getJobs = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { page, limit, offset, order } = parseListQuery(req.query, { fields: JOB_SEARCH_FIELDS, defaultLimit: 10 });
  const whereConditions = buildJobSearch(req.query, {
    staff: req.user?.role === "recruiter" ? req.user : undefined,
  });

  const { count, rows: jobs } = await Job.findAndCountAll({
    where: whereConditions,
    attributes: JOB_LIST_ATTRIBUTES,
    include: jobSearchListIncludes,
    order,
    limit,
    offset,
  });

  res.json({
    success: true,
    data: {
      jobs: await withSubmissionCounts(jobs),
      pagination: buildPagination(count, page, limit),
    },
  });
});

// AI-powered job search: extracts structured filters (keywords, location,
// job type, remote, experience, salary) from a recruiter's free-text query
// via Gemini, then runs the exact same query/ranking buildJobSearch
// uses for manual search - so results behave identically, just with AI
// filling in the filter form instead of the recruiter typing it by hand.
export const aiSearchJobs = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { query } = req.body;

  if (!query || !query.trim()) {
    throw createError("A search query is required", 400);
  }

  const { page, limit, offset } = parsePaging(req.body, 10);

  const extracted = await parseJobSearchQuery(query);

  const whereConditions = buildJobSearch(
    {
      terms: toJobSearchTerms(extracted.keywords),
      location: extracted.location || undefined,
      job_type: extracted.job_type || undefined,
      salary_min: extracted.salary_min ?? undefined,
      experience_min: extracted.experience_min ?? undefined,
      remote_work_allowed: extracted.remote_work_allowed ?? undefined,
    },
    { staff: req.user },
  );

  const { count, rows: jobs } = await Job.findAndCountAll({
    where: whereConditions,
    attributes: JOB_LIST_ATTRIBUTES,
    include: jobSearchListIncludes,
    order: [["created_at", "DESC"]],
    limit,
    offset,
  });

  res.json({
    success: true,
    data: {
      jobs: await withSubmissionCounts(jobs),
      extracted,
      pagination: buildPagination(count, page, limit),
    },
  });
});

// Get single job by ID
export const getJobById = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  const job = await Job.findByPk(id, {
    include: [
      {
        model: User,
        as: "creator",
        attributes: ["id", "email"],
        include: [
          {
            model: Recruiter,
            as: "recruiterProfile",
            attributes: ["first_name", "last_name", "company_name"],
          },
        ],
      },
    ],
  });

  if (!job) {
    throw createError("Job not found", 404);
  }

  // From outside only published jobs can be opened, and confidential ones by whoever is part of them already.
  if (!req.user && job.is_confidential) {
    throw createError("Job not found", 404);
  }
  if (req.user?.role !== "recruiter" && job.status !== "active") {
    throw createError("Job not found", 404);
  }

  res.json({
    success: true,
    data: { job },
  });
});

// Create new job (recruiters only)
export const createJob = asyncHandler(async (req: AuthRequest, res: Response) => {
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
    experience_min,
    experience_max,
    required_skills,
    preferred_skills,
    education_requirements,
    status,
    priority,
    positions_available,
    max_submissions_allowed,
    vendor_eligible,
    remote_work_allowed,
    start_date,
    end_date,
    application_deadline,
    assigned_to,
  } = req.body;

  const job = await Job.create({
    title,
    description,
    external_description,
    company_name,
    location,
    city,
    state,
    country: country || DEFAULT_COUNTRY,
    job_type,
    salary_min: salary_min ? parseFloat(salary_min) : undefined,
    salary_max: salary_max ? parseFloat(salary_max) : undefined,
    salary_currency: salary_currency || "USD",
    experience_min: experience_min ? parseInt(experience_min) : undefined,
    experience_max: experience_max ? parseInt(experience_max) : undefined,
    required_skills: required_skills || [],
    preferred_skills: preferred_skills || [],
    education_requirements,
    status: status || "draft",
    priority: priority || "medium",
    positions_available: positions_available || 1,
    max_submissions_allowed,
    vendor_eligible: vendor_eligible !== undefined ? vendor_eligible : true,
    remote_work_allowed: remote_work_allowed || false,
    start_date: start_date ? new Date(start_date) : undefined,
    end_date: end_date ? new Date(end_date) : undefined,
    application_deadline: application_deadline ? new Date(application_deadline) : undefined,
    created_by: userId!,
    assigned_to: assigned_to || userId,
  });

  // Fetch the created job with associations
  const createdJob = await Job.findByPk(job.id, {
    include: [
      {
        model: User,
        as: "creator",
        attributes: ["id", "email"],
        include: [
          {
            model: Recruiter,
            as: "recruiterProfile",
            attributes: ["first_name", "last_name", "company_name"],
          },
        ],
      },
    ],
  });

  res.status(201).json({
    success: true,
    data: { job: createdJob },
    message: "Job created successfully",
  });
});

// Update job (recruiters only)
export const updateJob = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  const job = await Job.findByPk(id);
  if (!job) {
    throw createError("Job not found", 404);
  }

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
    experience_min,
    experience_max,
    required_skills,
    preferred_skills,
    education_requirements,
    status,
    priority,
    positions_available,
    max_submissions_allowed,
    vendor_eligible,
    remote_work_allowed,
    start_date,
    end_date,
    application_deadline,
    assigned_to,
  } = req.body;

  assertMayAssignJob(job, req.user, assigned_to);

  await job.update({
    title: title || job.title,
    description: description || job.description,
    external_description: external_description !== undefined ? external_description : job.external_description,
    company_name: company_name || job.company_name,
    location: location || job.location,
    city: city !== undefined ? city : job.city,
    state: state !== undefined ? state : job.state,
    country: country !== undefined ? country : job.country,
    job_type: job_type || job.job_type,
    salary_min: salary_min !== undefined ? parseFloat(salary_min) : job.salary_min,
    salary_max: salary_max !== undefined ? parseFloat(salary_max) : job.salary_max,
    salary_currency: salary_currency || job.salary_currency,
    experience_min: experience_min !== undefined ? parseInt(experience_min) : job.experience_min,
    experience_max: experience_max !== undefined ? parseInt(experience_max) : job.experience_max,
    required_skills: required_skills !== undefined ? required_skills : job.required_skills,
    preferred_skills: preferred_skills !== undefined ? preferred_skills : job.preferred_skills,
    education_requirements: education_requirements !== undefined ? education_requirements : job.education_requirements,
    status: status || job.status,
    priority: priority || job.priority,
    positions_available: positions_available !== undefined ? positions_available : job.positions_available,
    max_submissions_allowed:
      max_submissions_allowed !== undefined ? max_submissions_allowed : job.max_submissions_allowed,
    vendor_eligible: vendor_eligible !== undefined ? vendor_eligible : job.vendor_eligible,
    remote_work_allowed: remote_work_allowed !== undefined ? remote_work_allowed : job.remote_work_allowed,
    start_date: start_date !== undefined ? (start_date ? new Date(start_date) : undefined) : job.start_date,
    end_date: end_date !== undefined ? (end_date ? new Date(end_date) : undefined) : job.end_date,
    application_deadline:
      application_deadline !== undefined
        ? application_deadline
          ? new Date(application_deadline)
          : undefined
        : job.application_deadline,
    assigned_to: assigned_to !== undefined ? assigned_to : job.assigned_to,
  });

  // Fetch updated job with associations
  const updatedJob = await Job.findByPk(job.id, {
    include: [
      {
        model: User,
        as: "creator",
        attributes: ["id", "email"],
        include: [
          {
            model: Recruiter,
            as: "recruiterProfile",
            attributes: ["first_name", "last_name", "company_name"],
          },
        ],
      },
    ],
  });

  res.json({
    success: true,
    data: { job: updatedJob },
    message: "Job updated successfully",
  });
});

// Delete job (recruiters only)
export const deleteJob = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  const job = await Job.findByPk(id);
  if (!job) {
    throw createError("Job not found", 404);
  }

  // Check if job has submissions
  const submissionCount = await Submission.count({ where: { job_id: id } });
  if (submissionCount > 0) {
    throw createError("Cannot delete job with existing submissions. Please close the job instead.", 400);
  }

  const attachedFiles: string[] = (job.attachments || []).map((attachment) => attachment.url);
  await job.destroy();
  attachedFiles.forEach((url) => deleteStoredDocument(url).catch(() => {}));

  res.json({
    success: true,
    message: "Job deleted successfully",
  });
});

const buildParsedJobEmbeddingText = (parsed: ParsedJobDescription, title: string, companyName: string): string =>
  [
    title,
    companyName,
    parsed.location,
    parsed.description,
    parsed.required_skills.join(", "),
    parsed.preferred_skills.join(", "),
  ]
    .filter((part): part is string => !!part && part.trim().length > 0)
    .join(". ");

// Shared by the file-upload and free-text job parsing entry points (Import
// From File / AI Assistant / From Email all funnel into this) - builds the
// draft job, its embedding, and (when a file was involved) its attachment.
const createDraftJobFromParsedDescription = async (
  parsed: ParsedJobDescription,
  userId: string,
  source: "file" | "text",
  file?: { tempFilePath: string; filename: string; originalname: string; mimetype: string },
) => {
  let companyName = parsed.company_name;
  if (!companyName) {
    const recruiterProfile = await Recruiter.findOne({ where: { user_id: userId } });
    companyName = recruiterProfile?.company_name || "Unknown Company";
  }

  const title = parsed.title || "Untitled Position";

  const job = await Job.create({
    title,
    description: parsed.description,
    company_name: companyName,
    location: parsed.location || "Remote",
    city: parsed.city,
    state: parsed.state,
    country: parsed.country || DEFAULT_COUNTRY,
    job_type: parsed.job_type || "full_time",
    salary_min: parsed.salary_min,
    salary_max: parsed.salary_max,
    salary_currency: parsed.salary_currency || "USD",
    experience_min: parsed.experience_min_years,
    experience_max: parsed.experience_max_years,
    required_skills: parsed.required_skills,
    preferred_skills: parsed.preferred_skills,
    education_requirements: parsed.education_requirements,
    status: "draft",
    priority: "medium",
    positions_available: parsed.positions_available || 1,
    vendor_eligible: true,
    remote_work_allowed: false,
    created_by: userId,
    assigned_to: userId,
  });

  if (file) {
    const uploaded = await uploadDocument(file.tempFilePath, file.filename, file.mimetype);
    await job.update({
      attachments: [
        {
          url: uploaded.key,
          name: file.originalname,
          by: userId,
          at: new Date().toISOString(),
        },
      ],
    });
  }

  // Candidate matching prepares this itself if it is missing by then.
  runInBackground("prepare job for AI matching", async () => {
    const embedding = await getEmbedding(buildParsedJobEmbeddingText(parsed, title, companyName));
    await persistEmbedding(job, "jobs", embedding);
  });

  const created = await Job.findByPk(job.id, {
    include: [
      {
        model: User,
        as: "creator",
        attributes: ["id", "email"],
        include: [
          {
            model: Recruiter,
            as: "recruiterProfile",
            attributes: ["first_name", "last_name", "company_name"],
          },
        ],
      },
    ],
  });

  logger.info(`Recruiter ${userId} created draft job ${job.job_id} via ${source}-based job parsing`);
  return created;
};

// Upload + AI-parse a job description document and create a draft job from it (recruiters only)
export const parseJobDescriptionAndCreateJob = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;

  if (!req.file) {
    throw createError("A job description file (PDF, DOCX, or TXT) is required", 400);
  }

  const tempFilePath = req.file.path;
  const cleanupTempFile = () => fs.unlink(tempFilePath).catch(() => {});

  let text: string;
  try {
    text = await extractText(tempFilePath, req.file.originalname);
  } catch (error) {
    await cleanupTempFile();
    if (error instanceof UnreadableFileError) {
      throw createError(error.message, 400);
    }
    throw error;
  }

  let parsed: ParsedJobDescription;
  try {
    parsed = await parseJobDescription(text);
  } catch (error) {
    await cleanupTempFile();
    if (error instanceof AIParsingError) {
      throw createError(error.message, 502);
    }
    throw error;
  }

  const created = await createDraftJobFromParsedDescription(parsed, userId!, "file", {
    tempFilePath,
    filename: req.file.filename,
    originalname: req.file.originalname,
    mimetype: req.file.mimetype,
  });

  res.status(201).json({
    success: true,
    message: "Job description parsed and draft job created successfully",
    data: { job: created, parsed },
  });
});

// AI-parse free-text (a pasted email, or a recruiter's own description of the
// role) and create a draft job from it - same pipeline as the file-upload
// flow, minus the file extraction/attachment step. Backs the "AI Assistant"
// and "From Email" create-job entry points.
export const parseJobTextAndCreateJob = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;

  const { text } = req.body;
  if (!text || !text.trim()) {
    throw createError("Job description text is required", 400);
  }

  let parsed: ParsedJobDescription;
  try {
    parsed = await parseJobDescription(text);
  } catch (error) {
    if (error instanceof AIParsingError) {
      throw createError(error.message, 502);
    }
    throw error;
  }

  const created = await createDraftJobFromParsedDescription(parsed, userId!, "text");

  res.status(201).json({
    success: true,
    message: "Job description parsed and draft job created successfully",
    data: { job: created, parsed },
  });
});
