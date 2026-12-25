import { mapLimited } from "../utils/mapLimited";
import { Response } from "express";
import { Includeable, Op, QueryTypes, WhereOptions, literal } from "sequelize";
import bcrypt from "bcrypt";
import crypto from "crypto";
import fs from "fs/promises";
import {
  Interview,
  User,
  Candidate,
  Experience,
  Education,
  CandidateSkill,
  CandidateResume,
  Submission,
  Placement,
  Job,
} from "../models";
import { sequelize } from "../config/database";
import { likeOp } from "../utils/searchOperators";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { jobStaffScope } from "../utils/jobPermissions";
import { AuthRequest } from "../middleware/auth";
import { logger } from "../utils/logger";
import {
  extractText,
  getEmbedding,
  parseResume,
  parseFlexibleDate,
  ParsedResume,
  SkillCategory,
  UnsupportedFileTypeError,
  EmptyDocumentError,
  AIParsingError,
  scoreJobFit,
} from "../services/aiParsingService";
import { persistEmbedding, findTopMatches, MatchResult } from "../services/embeddingService";
import { addResume, deleteResume, listResumes } from "../services/resumeService";
import { deleteCandidateRecords } from "../services/candidateDeletion";
import { uploadDocument } from "../services/storageService";
import { buildPagination, getFacetOptions, ListFields, parseListQuery, searchAny } from "../utils/listQuery";
import { CANDIDATE_LIST_ATTRIBUTES } from "../utils/listAttributes";
import { runInBackground } from "../utils/background";
import { normalizeNotesHistory } from "../utils/notesAndAttachments";
import { countSubmissionsBy } from "../utils/submissionCounts";
import type { Conditions, CountRow } from "../types/records";
import type { CandidateAttributes } from "../models/Candidate";

const candidateListFields: ListFields = {
  candidate_id: { path: "candidate_id", filterable: false },
  name: { path: "first_name", sort: ["first_name", "last_name"], filterable: false },
  location: { path: "location" },
  experience: { path: "experience_years", filterable: false },
  availability_status: { path: "availability_status" },
  current_salary: { path: "current_salary", filterable: false },
  salary: { path: "expected_salary", filterable: false },
  submissions: {
    path: "id",
    sort: [literal('(SELECT COUNT(*) FROM "submissions" WHERE "submissions"."candidate_id" = "Candidate"."id")')],
    filterable: false,
  },
  rating: { path: "rating", filterable: false },
  updated_at: { path: "updated_at", filterable: false },
  created_at: { path: "created_at", filterable: false },
};

const VERIFIED_CANDIDATE = { role: "candidate", email_verified: true };

// Only verified candidates are listed, each with what a row or result card
// shows. A function, because Sequelize changes the include objects it is given.
const candidateListIncludes = (): Includeable[] => [
  {
    model: User,
    as: "user",
    where: VERIFIED_CANDIDATE,
    attributes: ["id", "email", "status", "created_at"],
  },
  {
    model: Experience,
    as: "experiences",
    attributes: ["id", "candidate_id", "job_title", "company_name", "start_date", "end_date", "is_current"],
    separate: true,
    order: [["start_date", "DESC"]],
    limit: 3,
  },
  {
    model: Education,
    as: "education",
    attributes: ["id", "candidate_id", "degree", "field_of_study", "institution_name", "start_date", "end_date"],
    separate: true,
    order: [["start_date", "DESC"]],
    limit: 2,
  },
  {
    model: CandidateSkill,
    as: "candidateSkills",
    attributes: ["id", "candidate_id", "skill_name", "category", "proficiency_level", "is_primary"],
    separate: true,
    order: [["is_primary", "DESC"]],
  },
];

// Search candidates (for recruiters)
export const searchCandidates = asyncHandler(async (req: AuthRequest, res: Response) => {
  const {
    search,
    location,
    skills,
    experience_min,
    experience_max,
    salary_min,
    salary_max,
    availability_status,
    placement_status,
  } = req.query;

  if (req.query.facet) {
    const options = await getFacetOptions(Candidate, candidateListFields, String(req.query.facet), {}, [
      { model: User, as: "user", attributes: [], where: VERIFIED_CANDIDATE },
    ]);
    res.json({ success: true, data: { options } });
    return;
  }

  const { page, limit, offset, order, filterConditions } = parseListQuery(req.query, {
    fields: candidateListFields,
  });

  // Build where conditions for candidates
  const candidateWhere: Conditions = {};
  const conditions: Conditions[] = [candidateWhere, ...filterConditions];

  // Search in name and bio
  if (search) {
    conditions.push(searchAny(search, ["first_name", "last_name", "candidate_id", "bio", "location", "user.email"]));
  }

  // Location filter
  if (location) {
    candidateWhere.location = { [likeOp]: `%${location}%` };
  }

  // Experience filter
  if (experience_min || experience_max) {
    candidateWhere.experience_years = {
      ...(experience_min ? { [Op.gte]: Number(experience_min) } : {}),
      ...(experience_max ? { [Op.lte]: Number(experience_max) } : {}),
    };
  }

  // Salary filter
  if (salary_min || salary_max) {
    candidateWhere.expected_salary = {
      ...(salary_min ? { [Op.gte]: Number(salary_min) } : {}),
      ...(salary_max ? { [Op.lte]: Number(salary_max) } : {}),
    };
  }

  // Availability status filter
  if (availability_status) {
    candidateWhere.availability_status = availability_status;
  }

  // Placement status filter - "placed" has no field on Candidate itself,
  // so it's derived from having at least one real Placement row; "active"
  // is everyone still in the talent pool who hasn't been placed yet.
  if (placement_status === "placed" || placement_status === "active") {
    const placedIds = literal('(SELECT "candidate_id" FROM "placements")');
    conditions.push({ id: { [placement_status === "placed" ? Op.in : Op.notIn]: placedIds } });
  }

  // Skills filter. A subquery rather than a join, so the candidate still comes
  // back with all their skills and is counted once.
  if (skills) {
    const names = (skills as string)
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (names.length > 0) {
      const list = names.map((name) => sequelize.escape(name)).join(", ");
      conditions.push({
        id: {
          [Op.in]: literal(`(SELECT "candidate_id" FROM "candidate_skills" WHERE LOWER("skill_name") IN (${list}))`),
        },
      });
    }
  }

  const { count, rows: candidates } = await Candidate.findAndCountAll({
    where: { [Op.and]: conditions },
    attributes: CANDIDATE_LIST_ATTRIBUTES,
    include: candidateListIncludes(),
    order,
    limit,
    offset,
    subQuery: false,
    distinct: true,
  });

  const submissionCounts = await countSubmissionsBy(
    "candidate_id",
    candidates.map((c) => c.id),
  );
  const candidatesWithCounts = candidates.map((candidate) => ({
    ...candidate.toJSON(),
    submissions_count: submissionCounts.get(candidate.id) ?? 0,
  }));

  res.json({
    success: true,
    data: {
      candidates: candidatesWithCounts,
      pagination: buildPagination(count, page, limit),
    },
  });
});

// Get candidate details with full profile (for recruiters)
export const getCandidateDetails = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  const candidate = await Candidate.findByPk(id, {
    include: [
      {
        model: User,
        as: "user",
        attributes: ["id", "email", "status", "created_at", "last_login_at"],
      },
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
        ],
      },
      {
        model: CandidateResume,
        as: "resumes",
        order: [["created_at", "DESC"]],
      },
    ],
  });

  if (!candidate) {
    throw createError("Candidate not found", 404);
  }

  // The profile is for every recruiter. What happened on a job, with its notes
  // and feedback, is for the recruiters on that job.
  const allSubmissions = await Submission.count({ where: { candidate_id: id } });
  const { rows: submissions, count: visibleSubmissions } = await Submission.findAndCountAll({
    where: { candidate_id: id },
    include: [
      {
        model: Job,
        as: "job",
        attributes: ["id", "job_id", "title", "company_name", "status"],
        where: jobStaffScope(req.user?.userId),
      },
    ],
    order: [["submitted_at", "DESC"]],
    limit: 100,
  });

  const interviews = await Interview.findAll({
    where: { submission_id: submissions.map((submission) => submission.id) },
    attributes: ["id", "submission_id", "interview_type", "scheduled_at", "status", "feedback"],
    order: [["scheduled_at", "DESC"]],
  });

  res.json({
    success: true,
    data: {
      candidate,
      submissions: await Promise.all(
        submissions.map(async (submission) => ({
          ...submission.toJSON(),
          notes_history: await normalizeNotesHistory(submission.notes_history),
        })),
      ),
      interviews,
      other_submissions: allSubmissions - visibleSubmissions,
    },
  });
});

// Update candidate profile (by recruiter)
export const updateCandidateByRecruiter = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  const candidate = await Candidate.findByPk(id);
  if (!candidate) {
    throw createError("Candidate not found", 404);
  }

  const allowedFields = [
    "first_name",
    "last_name",
    "phone",
    "location",
    "bio",
    "current_salary",
    "expected_salary",
    "experience_years",
    "availability_status",
    "linkedin_url",
    "portfolio_url",
    "rating",
  ];
  // Fields with Sequelize isUrl validation — empty string must become null
  const urlFields = new Set(["linkedin_url", "portfolio_url"]);

  const updateData: Record<string, unknown> = {};
  allowedFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      const val = req.body[field];
      updateData[field] = urlFields.has(field) && val === "" ? null : val;
    }
  });

  await candidate.update(updateData);

  const updated = await Candidate.findByPk(id, {
    include: [
      { model: User, as: "user", attributes: ["id", "email", "status"] },
      { model: Experience, as: "experiences", order: [["start_date", "DESC"]] },
      { model: Education, as: "education", order: [["start_date", "DESC"]] },
      { model: CandidateSkill, as: "candidateSkills", order: [["is_primary", "DESC"]] },
    ],
  });

  res.json({
    success: true,
    message: "Candidate profile updated successfully",
    data: { candidate: updated },
  });
});

// Get candidate statistics (for dashboard)
export const getCandidateStats = asyncHandler(async (req: AuthRequest, res: Response) => {
  // Get total candidates
  const totalCandidates = await Candidate.count({
    include: [
      {
        model: User,
        as: "user",
        where: { email_verified: true },
      },
    ],
  });

  // Get candidates by availability status
  const availabilityStats = await Candidate.findAll({
    attributes: ["availability_status", [sequelize.fn("COUNT", sequelize.col("Candidate.id")), "count"]],
    include: [
      {
        model: User,
        as: "user",
        where: { email_verified: true },
        attributes: [],
      },
    ],
    group: ["availability_status"],
    raw: true,
  });

  // Get candidates by experience level
  const experienceStats = await sequelize.query(
    `
    SELECT 
      CASE 
        WHEN experience_years <= 2 THEN 'Entry Level'
        WHEN experience_years <= 5 THEN 'Mid Level'
        WHEN experience_years <= 10 THEN 'Senior Level'
        ELSE 'Executive Level'
      END as experience_level,
      COUNT(*) as count
    FROM candidates c
    INNER JOIN users u ON c.user_id = u.id
    WHERE u.email_verified = true
    GROUP BY experience_level
  `,
    { type: QueryTypes.SELECT },
  );

  // Get recent candidates (last 30 days)
  const recentCandidates = await Candidate.count({
    include: [
      {
        model: User,
        as: "user",
        where: {
          email_verified: true,
          created_at: {
            [Op.gte]: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          },
        },
      },
    ],
  });

  // Get top skills
  const topSkills = await CandidateSkill.findAll({
    attributes: ["skill_name", [sequelize.fn("COUNT", sequelize.col("skill_name")), "count"]],
    group: ["skill_name"],
    order: [[sequelize.fn("COUNT", sequelize.col("skill_name")), "DESC"]],
    limit: 10,
    raw: true,
  });

  // KPI cards for the Candidates list page. "Available"/"Interviewing" come
  // straight from availabilityStats above; "Placed" has no field on
  // Candidate itself, so it's derived from having at least one real
  // Placement row. "Active" is the complement of Placed - everyone still in
  // the talent pool who hasn't been placed yet (there's no separate
  // archived/inactive flag on Candidate, so "all candidates" minus "placed"
  // is the only real, non-overlapping definition available).
  const availabilityCountMap: Record<string, number> = {};
  for (const row of availabilityStats as unknown as CountRow<"availability_status">[]) {
    availabilityCountMap[row.availability_status] = Number(row.count);
  }
  const availableCount = availabilityCountMap.available || 0;
  const interviewingCount = availabilityCountMap.interviewing || 0;

  const placedCandidateIds = await Placement.findAll({
    attributes: [[sequelize.fn("DISTINCT", sequelize.col("candidate_id")), "candidate_id"]],
    raw: true,
  });
  const placedCount = placedCandidateIds.length;
  const activeCount = Math.max(0, totalCandidates - placedCount);

  const totalSubmissions = await Submission.count();

  const ratingResult = (await Candidate.findOne({
    attributes: [[sequelize.fn("AVG", sequelize.col("rating")), "avgRating"]],
    where: { rating: { [Op.ne]: null } },
    raw: true,
  })) as unknown as { avgRating: number | string | null } | null;
  const avgRating = ratingResult?.avgRating != null ? Number(ratingResult.avgRating) : null;

  res.json({
    success: true,
    data: {
      totalCandidates,
      recentCandidates,
      availabilityStats,
      experienceStats,
      topSkills,
      activeCount,
      availableCount,
      interviewingCount,
      placedCount,
      totalSubmissions,
      avgRating,
    },
  });
});

// Create a new candidate profile (by recruiter)
export const createCandidate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { first_name, last_name, email, phone, location, experience_years, expected_salary, availability_status } =
    req.body;

  const existingUser = await User.findOne({
    where: { email: email.toLowerCase() },
  });
  if (existingUser) {
    throw createError("A user with this email already exists", 409);
  }

  // Recruiter-added candidates are activated immediately so they
  // appear in search results without going through OTP verification.
  const tempPassword = crypto.randomBytes(9).toString("base64");
  const hashedPassword = await bcrypt.hash(tempPassword, 12);

  const candidate = await sequelize.transaction(async (transaction) => {
    const user = await User.create(
      {
        email: email.toLowerCase(),
        password: hashedPassword,
        role: "candidate",
        status: "active",
        email_verified: true,
        email_verified_at: new Date(),
      },
      { transaction },
    );
    return Candidate.create(
      {
        user_id: user.id,
        created_by: req.user?.userId,
        first_name,
        last_name,
        phone,
        location,
        experience_years,
        expected_salary,
        availability_status: availability_status || "available",
      },
      { transaction },
    );
  });
  runInBackground("prepare candidate for AI search", () => embedCandidates({ id: candidate.id }));

  const created = await Candidate.findByPk(candidate.id, {
    include: [{ model: User, as: "user", attributes: ["id", "email", "status", "created_at"] }],
  });

  logger.info(`Recruiter ${req.user?.userId} created candidate profile for ${email}`);

  res.status(201).json({
    success: true,
    message: "Candidate created successfully",
    data: { candidate: created },
  });
});

// Delete a candidate profile (by recruiter)
export const deleteCandidate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  const candidate = await Candidate.findByPk(id);
  if (!candidate) {
    throw createError("Candidate not found", 404);
  }

  await deleteCandidateRecords(candidate);

  logger.info(`Recruiter ${req.user?.userId} deleted candidate ${id}`);

  res.json({
    success: true,
    message: "Candidate deleted successfully",
  });
});

const buildCandidateEmbeddingText = (parsed: ParsedResume): string => {
  const experienceText = parsed.experience
    .map((exp) => [exp.title, exp.employer].filter(Boolean).join(" at "))
    .filter((s) => s.length > 0)
    .join(", ");

  const educationText = parsed.education
    .map((edu) => [edu.degree, edu.field, edu.institution].filter(Boolean).join(" "))
    .filter((s) => s.length > 0)
    .join(", ");

  return [
    parsed.name,
    parsed.current_job_title,
    parsed.current_employer,
    parsed.location,
    parsed.summary,
    parsed.skills.map((s) => s.name).join(", "),
    parsed.certifications.join(", "),
    experienceText,
    educationText,
  ]
    .filter((part): part is string => !!part && part.trim().length > 0)
    .join(". ");
};

// Upload + AI-parse a resume and create a full candidate record from it (recruiter-only)
export const parseResumeAndCreateCandidate = asyncHandler(async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    throw createError("A resume file (PDF, DOCX, or TXT) is required", 400);
  }

  const tempFilePath = req.file.path;
  const cleanupTempFile = () => fs.unlink(tempFilePath).catch(() => {});

  let text: string;
  try {
    text = await extractText(tempFilePath, req.file.originalname);
  } catch (error) {
    await cleanupTempFile();
    if (error instanceof UnsupportedFileTypeError || error instanceof EmptyDocumentError) {
      throw createError(error.message, 400);
    }
    throw error;
  }

  let parsed: ParsedResume;
  try {
    parsed = await parseResume(text);
  } catch (error) {
    await cleanupTempFile();
    if (error instanceof AIParsingError) {
      throw createError(error.message, 502);
    }
    throw error;
  }

  if (!parsed.email) {
    await cleanupTempFile();
    throw createError("Could not find an email address in this resume. Please add this candidate manually.", 400);
  }

  const email = parsed.email.toLowerCase();
  const existingUser = await User.findOne({ where: { email } });
  if (existingUser) {
    await cleanupTempFile();

    if (existingUser.role === "candidate") {
      const existingCandidate = await Candidate.findOne({ where: { user_id: existingUser.id } });
      res.status(409).json({
        success: false,
        message: `A candidate with email ${email} already exists.`,
        data: { existing_candidate_id: existingCandidate?.id || null },
      });
      return;
    }

    // The email belongs to a non-candidate account (recruiter/vendor/admin).
    // Since emails are unique across all users, a new candidate profile
    // can't be created for it - and it won't show up in the Candidates
    // table either, since there's no Candidate record for this user.
    res.status(409).json({
      success: false,
      message: `The email ${email} is already registered to an existing ${existingUser.role} account, so it can't be used for a new candidate profile. Please upload a resume with a different email address.`,
      data: { existing_candidate_id: null },
    });
    return;
  }

  const nameParts = (parsed.name || email.split("@")[0]).trim().split(/\s+/).filter(Boolean);
  const first_name = nameParts[0] || "New";
  const last_name = nameParts.slice(1).join(" ") || "Candidate";

  // Recruiter-added candidates are activated immediately, same as createCandidate.
  const tempPassword = crypto.randomBytes(9).toString("base64");
  const hashedPassword = await bcrypt.hash(tempPassword, 12);

  const experienceYears =
    parsed.total_experience_years !== undefined
      ? Math.max(0, Math.min(50, Math.round(parsed.total_experience_years)))
      : undefined;

  // The candidate, its resume, work history, education, and skills are all
  // created together. Without a transaction, a failure partway through
  // (e.g. an Experience/Education record that violates a constraint) would
  // leave an orphaned User behind - and since that email is now "taken",
  // every retry would incorrectly report "candidate already exists" even
  // though no usable candidate was ever created.
  let candidateId: string;
  let uploaded: { key: string; url: string };
  try {
    const result = await sequelize.transaction(async (transaction) => {
      const user = await User.create(
        {
          email,
          password: hashedPassword,
          role: "candidate",
          status: "active",
          email_verified: true,
          email_verified_at: new Date(),
        },
        { transaction },
      );

      const candidate = await Candidate.create(
        {
          user_id: user.id,
          created_by: req.user?.userId,
          first_name,
          last_name,
          phone: parsed.phone,
          location: parsed.location,
          experience_years: experienceYears,
          skills: parsed.skills.map((s) => s.name),
          bio: parsed.summary,
          linkedin_url: parsed.linkedin_url,
          portfolio_url: parsed.portfolio_url,
          availability_status: "available",
        },
        { transaction },
      );

      const uploadedDoc = await uploadDocument(tempFilePath, req.file!.filename, req.file!.mimetype);
      await CandidateResume.create(
        {
          candidate_id: candidate.id,
          file_url: uploadedDoc.key,
          file_name: req.file!.originalname,
          is_primary: true,
        },
        { transaction },
      );
      await candidate.update({ resume_url: uploadedDoc.key }, { transaction });

      // Work history: only persist entries that have both an employer/title
      // and a parseable start date - Experience requires all three, and we
      // never fabricate a placeholder for a missing one. Entries that don't
      // qualify remain visible in `parsed.experience` for manual entry/review.
      let sawCurrentRole = false;
      for (const exp of parsed.experience) {
        if (!exp.employer || !exp.title) continue;
        const startDate = parseFlexibleDate(exp.start_date);
        if (!startDate) continue;

        const isCurrent = !!exp.is_current && !sawCurrentRole;
        if (isCurrent) sawCurrentRole = true;

        await Experience.create(
          {
            candidate_id: candidate.id,
            job_title: exp.title,
            company_name: exp.employer,
            location: exp.location,
            start_date: startDate,
            end_date: isCurrent ? undefined : parseFlexibleDate(exp.end_date),
            is_current: isCurrent,
            description: exp.description,
            achievements: exp.responsibilities || [],
            technologies: exp.technologies || [],
          },
          { transaction },
        );
      }

      // Education: only persist entries with both a degree and an
      // institution (the model's required fields). Dates are optional and
      // left blank when the resume doesn't state them.
      let sawCurrentEducation = false;
      for (const edu of parsed.education) {
        if (!edu.degree || !edu.institution) continue;

        const isCurrent = !!edu.is_current && !sawCurrentEducation;
        if (isCurrent) sawCurrentEducation = true;

        await Education.create(
          {
            candidate_id: candidate.id,
            institution_name: edu.institution,
            degree: edu.degree,
            field_of_study: edu.field,
            start_date: parseFlexibleDate(edu.start_date),
            end_date: isCurrent ? undefined : parseFlexibleDate(edu.end_date),
            is_current: isCurrent,
            grade: edu.grade,
          },
          { transaction },
        );
      }

      // Structured skills, including certifications tagged as
      // "certification", de-duplicated case-insensitively to satisfy the
      // unique (candidate_id, skill_name) constraint.
      const skillMap = new Map<string, { name: string; category: SkillCategory }>();
      for (const skill of parsed.skills) {
        skillMap.set(skill.name.toLowerCase(), skill);
      }
      for (const cert of parsed.certifications) {
        const key = cert.toLowerCase();
        if (!skillMap.has(key)) skillMap.set(key, { name: cert, category: "certification" });
      }
      if (skillMap.size > 0) {
        await CandidateSkill.bulkCreate(
          Array.from(skillMap.values()).map(({ name, category }) => ({
            candidate_id: candidate.id,
            skill_name: name,
            category,
            proficiency_level: "intermediate" as const,
            is_primary: false,
          })),
          { transaction },
        );
      }

      return { candidateId: candidate.id, uploaded: uploadedDoc };
    });
    candidateId = result.candidateId;
    uploaded = result.uploaded;
  } finally {
    await cleanupTempFile();
  }

  const created = await Candidate.findByPk(candidateId, {
    include: [
      { model: User, as: "user", attributes: ["id", "email", "status", "created_at"] },
      { model: Experience, as: "experiences", order: [["start_date", "DESC"]] },
      { model: Education, as: "education", order: [["start_date", "DESC"]] },
      { model: CandidateSkill, as: "candidateSkills" },
    ],
  });

  logger.info(`Recruiter ${req.user?.userId} created candidate ${email} via resume parsing`);
  runInBackground("prepare candidate for AI search", async () => {
    const embedding = await getEmbedding(buildCandidateEmbeddingText(parsed));
    if (created) await persistEmbedding(created, "candidates", embedding);
  });

  res.status(201).json({
    success: true,
    message: "Resume parsed and candidate created successfully",
    data: {
      candidate: created,
      resume_url: uploaded.url,
      parsed,
    },
  });
});

// Gemini's text embeddings have a high "noise floor": two completely
// unrelated profiles (e.g. a hotel GM vs. a Full Stack AI Engineer role)
// still land around cosine similarity ~0.45-0.55, while genuinely close
// profiles land around ~0.8-0.9. Showing the raw cosine value as a "% match"
// makes unrelated candidates look like a coin-flip match. Rescale the
// observed range onto 0-100% so the floor reads as ~0% and only profiles
// that are actually semantically close score highly.
const SEMANTIC_SIMILARITY_FLOOR = 0.5;
const SEMANTIC_SIMILARITY_CEIL = 0.9;

const rescaleSemanticScore = (cosineSimilarity: number): number => {
  const clamped = Math.min(Math.max(cosineSimilarity, SEMANTIC_SIMILARITY_FLOOR), SEMANTIC_SIMILARITY_CEIL);
  return (clamped - SEMANTIC_SIMILARITY_FLOOR) / (SEMANTIC_SIMILARITY_CEIL - SEMANTIC_SIMILARITY_FLOOR);
};

// Fraction of the job's required+preferred skills the candidate actually
// lists (case-insensitive exact match). Grounds the score in concrete,
// explainable overlap rather than relying purely on embedding similarity.
const skillOverlapScore = (jobSkills: string[], candidateSkills: string[]): number => {
  if (!jobSkills.length) return 0;
  const candidateSet = new Set(candidateSkills.map((s) => s.trim().toLowerCase()));
  const overlap = jobSkills.filter((skill) => candidateSet.has(skill.trim().toLowerCase())).length;
  return overlap / jobSkills.length;
};

// Common words in natural-language search queries ("find me a ... with
// ... years of experience") that carry no signal about the role/skills
// being searched for, so they're excluded from keyword matching below.
const QUERY_STOPWORDS = new Set([
  "find",
  "me",
  "a",
  "an",
  "the",
  "and",
  "or",
  "for",
  "with",
  "of",
  "to",
  "in",
  "on",
  "at",
  "is",
  "are",
  "who",
  "has",
  "have",
  "i",
  "need",
  "want",
  "someone",
  "person",
  "candidate",
  "candidates",
  "looking",
  "show",
  "search",
  "ideal",
  "experience",
  "experienced",
  "years",
  "year",
  "that",
  "this",
  "role",
  "job",
  "position",
]);

// Fraction of the meaningful words in a free-text search query that appear
// in the candidate's profile text. Embedding similarity for short queries
// ("find me a hotel manager") can stay low even for an exceptional match,
// so this gives a concrete, explainable fallback signal for free-text
// search when AI reranking is unavailable.
const keywordOverlapScore = (queryText: string, profileText: string): number => {
  const profileLower = profileText.toLowerCase();
  const keywords = Array.from(
    new Set(
      queryText
        .toLowerCase()
        .split(/[^a-z0-9+#]+/)
        .filter((word) => word.length > 2 && !QUERY_STOPWORDS.has(word)),
    ),
  );
  if (keywords.length === 0) return 0;
  const matched = keywords.filter((word) => profileLower.includes(word)).length;
  return matched / keywords.length;
};

/** What the scoring reads of a candidate, as a record or as plain data. */
export type CandidateProfile = Partial<CandidateAttributes> &
  Pick<Candidate, "candidateSkills" | "experiences" | "education">;

/** Skills kept as records, or the plain list of older profiles. */
export const skillNamesOf = (candidate?: CandidateProfile | null): string[] =>
  candidate?.candidateSkills?.length
    ? candidate.candidateSkills.map((skill) => skill.skill_name)
    : candidate?.skills || [];

type ScoredCandidate = CandidateProfile & { matchScore: number; matchReasoning?: string };

// Build a compact natural-language summary of a scored candidate's profile
// for the LLM fit-scoring prompt.
export const buildCandidateProfileText = (json: CandidateProfile): string => {
  const skills = skillNamesOf(json);
  const latestExperience = json.experiences?.[0];
  const latestEducation = json.education?.[0];

  return [
    [json.first_name, json.last_name].filter(Boolean).join(" "),
    latestExperience ? [latestExperience.job_title, latestExperience.company_name].filter(Boolean).join(" at ") : null,
    json.experience_years ? `${json.experience_years} years of professional experience` : null,
    json.bio,
    skills.length ? `Skills: ${skills.join(", ")}` : null,
    latestEducation ? [latestEducation.degree, latestEducation.field_of_study].filter(Boolean).join(" in ") : null,
    json.location,
  ]
    .filter((part): part is string => !!part && String(part).trim().length > 0)
    .join(". ");
};

// Only the top few embedding-ranked candidates are re-scored by the LLM
// (one Gemini call each, run in parallel) - this keeps latency/cost bounded
// while still giving the final ranking real AI judgment for the candidates
// that matter most.
const AI_RERANK_LIMIT = 8;
// More at once makes the AI service refuse some of them.
const AI_PARALLEL_REQUESTS = 4;

// Load Candidate+User (+experience/education/skills) records for matched IDs,
// preserving the score-sorted order from findTopMatches and attaching
// matchScore (+ matchReasoning when AI reranking ran).
//
// Scoring is two-stage:
// 1. A fast, deterministic score blends rescaled embedding similarity with
//    concrete skill overlap (when `jobSkills` is given) - used to pick which
//    candidates are worth an AI call, and as the fallback if AI is
//    unavailable.
// 2. The top `AI_RERANK_LIMIT` candidates are re-scored by Gemini
//    (`scoreJobFit`), which reasons over the actual job/query text and the
//    candidate's profile - this becomes the final matchScore shown to
//    recruiters.
const loadScoredCandidates = async (
  matches: MatchResult[],
  options: { jobSkills?: string[]; queryText?: string } = {},
) => {
  const { jobSkills, queryText } = options;
  if (matches.length === 0) return [];

  const candidates = await Candidate.findAll({
    where: { id: { [Op.in]: matches.map((m) => m.id) } },
    include: candidateListIncludes(),
  });

  const candidateMap = new Map(candidates.map((c) => [c.id, c]));
  const scoreMap = new Map(matches.map((m) => [m.id, m.score]));

  const scored = matches
    .map((m) => candidateMap.get(m.id))
    .filter((c): c is Candidate => !!c)
    .map((c) => {
      const json: CandidateProfile = c.toJSON();
      const semanticScore = rescaleSemanticScore(scoreMap.get(c.id) || 0);

      let combinedScore = semanticScore;
      if (jobSkills && jobSkills.length > 0) {
        const overlapScore = skillOverlapScore(jobSkills, skillNamesOf(json));
        combinedScore = 0.7 * semanticScore + 0.3 * overlapScore;
      } else if (queryText) {
        const overlapScore = keywordOverlapScore(queryText, buildCandidateProfileText(json));
        combinedScore = 0.4 * semanticScore + 0.6 * overlapScore;
      }

      return { ...json, matchScore: Math.round(combinedScore * 100) } as ScoredCandidate;
    })
    .sort((a, b) => b.matchScore - a.matchScore);

  if (queryText) {
    const toRerank = scored.slice(0, AI_RERANK_LIMIT);
    const aiScores = await mapLimited(toRerank, AI_PARALLEL_REQUESTS, (json) =>
      scoreJobFit(queryText, buildCandidateProfileText(json)),
    );

    toRerank.forEach((json, i) => {
      const ai = aiScores[i];
      if (ai) {
        json.matchScore = ai.score;
        json.matchReasoning = ai.reasoning;
      } else {
        json.matchReasoning =
          "AI reasoning is temporarily unavailable - this score reflects keyword and profile similarity only.";
      }
    });

    scored.sort((a, b) => b.matchScore - a.matchScore);
  }

  return scored;
};

const embedCandidates = async (where: WhereOptions, limit?: number): Promise<void> => {
  const candidates = await Candidate.findAll({ where, include: candidateListIncludes(), limit });
  await Promise.all(
    candidates.map(async (candidate) => {
      const text = buildCandidateProfileText(candidate.toJSON());
      if (!text.trim()) return;
      const vector = await getEmbedding(text);
      if (vector) await persistEmbedding(candidate, "candidates", vector);
    }),
  );
};

// AI search can't find a candidate without a vector: those added before vectors
// existed, or while the AI service was unavailable. Each AI search prepares a
// few more of them for the next one, so nobody waits for it.
const EMBEDDING_BACKFILL_LIMIT = 5;

const backfillEmbeddingsInBackground = () =>
  runInBackground("prepare candidates for AI search", () =>
    embedCandidates({ embedding: null }, EMBEDDING_BACKFILL_LIMIT),
  );

export const buildJobEmbeddingText = (job: Job): string =>
  [
    job.title,
    job.company_name,
    job.location,
    job.description,
    (job.required_skills || []).join(", "),
    (job.preferred_skills || []).join(", "),
  ]
    .filter((part): part is string => !!part && part.trim().length > 0)
    .join(". ");

// Rank candidates by semantic similarity to a job (recruiter-only)
export const matchCandidatesForJob = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { jobId } = req.params;
  const job = await Job.unscoped().findByPk(jobId);
  if (!job) {
    throw createError("Job not found", 404);
  }

  let queryVector = job.embedding ?? null;
  if (!queryVector) {
    queryVector = await getEmbedding(buildJobEmbeddingText(job));
    if (queryVector) {
      await persistEmbedding(job, "jobs", queryVector);
    }
  }

  if (!queryVector) {
    res.json({
      success: true,
      message: "AI matching is temporarily unavailable for this job.",
      data: {
        job: { id: job.id, job_id: job.job_id, title: job.title },
        candidates: [],
        skipped_count: 0,
      },
    });
    return;
  }

  backfillEmbeddingsInBackground();
  const { matches, skippedCount } = await findTopMatches("candidates", queryVector, 50);
  const jobSkills = [...(job.required_skills || []), ...(job.preferred_skills || [])];
  const candidates = await loadScoredCandidates(matches, {
    jobSkills,
    queryText: buildJobEmbeddingText(job),
  });

  res.json({
    success: true,
    data: {
      job: { id: job.id, job_id: job.job_id, title: job.title },
      candidates,
      skipped_count: skippedCount,
    },
  });
});

// Rank candidates by semantic similarity to free-form text (AI-prompt search box, recruiter-only)
export const matchCandidatesByText = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { text } = req.body;
  if (!text || typeof text !== "string" || !text.trim()) {
    throw createError("Search text is required", 400);
  }

  const queryVector = await getEmbedding(text.trim());
  if (!queryVector) {
    throw createError("AI matching is temporarily unavailable. Please try again later.", 502);
  }

  backfillEmbeddingsInBackground();
  const { matches, skippedCount } = await findTopMatches("candidates", queryVector, 50);
  const candidates = await loadScoredCandidates(matches, { queryText: text.trim() });

  res.json({
    success: true,
    data: { candidates, skipped_count: skippedCount },
  });
});

// Upload a resume on a candidate's behalf (recruiter-only) - the
// self-service equivalent (candidateController.uploadResumeFile) scopes by
// the logged-in candidate's own user id, which doesn't help a recruiter
// managing someone else's profile.
export const addCandidateResume = asyncHandler(async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    throw createError("A resume file is required", 400);
  }

  const candidate = await Candidate.findByPk(req.params.id);
  if (!candidate) {
    throw createError("Candidate not found", 404);
  }

  await addResume(candidate, req.file);
  res.json({
    success: true,
    message: "Resume uploaded successfully",
    data: { resumes: await listResumes(candidate) },
  });
});

// Delete one of a candidate's resumes (recruiter-only) - see addCandidateResume.
export const deleteCandidateResume = asyncHandler(async (req: AuthRequest, res: Response) => {
  const candidate = await Candidate.findByPk(req.params.id);
  if (!candidate) {
    throw createError("Candidate not found", 404);
  }

  await deleteResume(candidate, req.params.resumeId);
  res.json({
    success: true,
    message: "Resume deleted successfully",
    data: { resumes: await listResumes(candidate) },
  });
});
