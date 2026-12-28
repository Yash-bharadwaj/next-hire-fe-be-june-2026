import { DEFAULT_COUNTRY } from "../utils/country";
import { Response } from "express";
import fs from "fs/promises";
import { Job, User, Recruiter, Submission } from "../models";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { AuthRequest } from "../middleware/auth";
import { logger } from "../utils/logger";
import { parseJobDescription, type ParsedJobDescription } from "../ai/work/jobs";
import { parseJobSearch } from "../ai/work/jobSearch";
import { companyOf } from "../services/companies";
import { jobWithClientNumber, usualPeriod } from "../services/jobTerms";
import { findCountry } from "../services/locationService";
import { extractText, UnreadableFileError } from "../services/documentText";
import { deleteStoredDocument, uploadDocument } from "../services/storageService";
import { buildPagination, parseListQuery, parsePaging } from "../utils/listQuery";
import { buildJobSearch, JOB_SEARCH_FIELDS } from "../utils/jobSearch";
import { JOB_LIST_ATTRIBUTES } from "../utils/listAttributes";
import { withSubmissionCounts } from "../utils/submissionCounts";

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
// with AI, then runs the exact same query/ranking buildJobSearch
// uses for manual search - so results behave identically, just with AI
// filling in the filter form instead of the recruiter typing it by hand.
export const aiSearchJobs = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { query } = req.body;

  if (!query || !query.trim()) {
    throw createError("A search query is required", 400);
  }

  const { page, limit, offset } = parsePaging(req.body, 10);

  const extracted = await parseJobSearch(req.user!.userId, query);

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

// Shared by the file-upload and free-text job parsing entry points (Import
// From File / AI Assistant / From Email all funnel into this) - builds the
// draft job and (when a file was involved) its attachment.
const createDraftJobFromParsedDescription = async (
  parsed: ParsedJobDescription,
  userId: string,
  source: "file" | "text",
  file?: { tempFilePath: string; filename: string; originalname: string; mimetype: string },
) => {
  if (!parsed.title && !parsed.location && parsed.required_skills.length === 0) {
    const advice = file ? "Choose another one" : "Paste the job description itself, not only a link to it";
    throw createError(`No job was found in this ${source}. ${advice}`, 422);
  }
  const title = parsed.title || "Untitled Position";
  const job_type = parsed.job_type || "full_time";
  const country = parsed.country || DEFAULT_COUNTRY;
  // The same posting may be here already. Then the draft is made without the number, and the person is told.
  const isTaken = !!(await jobWithClientNumber(parsed.client_job_id));

  const job = await Job.create({
    title,
    description: parsed.description,
    // Without a client in the text, it is a job of their own company.
    company_name: parsed.company_name ?? (await companyOf(userId))!.name,
    location: parsed.location || "Remote",
    city: parsed.city,
    state: parsed.state,
    country,
    job_type,
    salary_min: parsed.salary_min,
    salary_max: parsed.salary_max,
    // A posting often names an amount only. Then it is in the money of its country.
    salary_currency: parsed.salary_currency ?? (await findCountry(country))?.currency ?? "USD",
    salary_period: parsed.salary_period ?? usualPeriod({ ...parsed, job_type }),
    experience_min: parsed.experience_min_years,
    experience_max: parsed.experience_max_years,
    required_skills: parsed.required_skills,
    preferred_skills: parsed.preferred_skills,
    education_requirements: parsed.education_requirements,
    client_job_id: isTaken ? undefined : parsed.client_job_id,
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
  return { job: created, parsed, ...(isTaken && { taken_number: parsed.client_job_id }) };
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

  const read = async () => {
    const parsed = await parseJobDescription(userId!, text);
    const { filename, originalname, mimetype } = req.file!;
    const file = { tempFilePath, filename, originalname, mimetype };
    return createDraftJobFromParsedDescription(parsed, userId!, "file", file);
  };
  const data = await read().catch(async (error) => {
    await cleanupTempFile();
    throw error;
  });

  res.status(201).json({
    success: true,
    message: "Job description parsed and draft job created successfully",
    data,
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

  const parsed = await parseJobDescription(userId!, text);
  const data = await createDraftJobFromParsedDescription(parsed, userId!, "text");

  res.status(201).json({
    success: true,
    message: "Job description parsed and draft job created successfully",
    data,
  });
});
