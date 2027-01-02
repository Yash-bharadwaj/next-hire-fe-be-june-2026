import { mapLimited } from "../utils/mapLimited";
import { Response } from "express";
import { Includeable, Op, literal } from "sequelize";
import { createCandidateFor, giveAddress, KNOWN_ELSEWHERE, unknownPassword } from "../services/newRecords";
import { createHash } from "node:crypto";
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
  Job,
} from "../models";
import { sequelize } from "../config/database";
import { ownedSql } from "../models/ownership";
import { findableCandidates } from "../utils/findableCandidates";
import { containing } from "../utils/searchOperators";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { jobStaffScope } from "../utils/jobPermissions";
import { AuthRequest } from "../middleware/auth";
import { logger } from "../utils/logger";
import { answerBy } from "../ai/gateway";
import { explainAi } from "../ai/problems";
import { findByText, findForJob, prepareNewCandidate, searcherOf, type Matches } from "../ai/searchData";
import { AiError } from "../ai/types";
import { aboutCandidate, aboutJob, skillNamesOf, type CandidateProfile } from "../ai/work/profiles";
import { parseResume, type ParsedResume, type SkillCategory } from "../ai/work/resumes";
import { scoreFit } from "../ai/work/scoring";
import { materialOfFile } from "../services/documentText";
import { parsePeriod } from "../utils/flexibleDate";
import { updateCandidateParts } from "../services/candidateParts";
import { addResume, deleteResume, listResumes } from "../services/resumeService";
import { findSimilarCandidates } from "../services/similarCandidates";
import { deleteCandidateRecords } from "../services/candidateDeletion";
import { uploadDocument } from "../services/storageService";
import { buildPagination, getFacetOptions, ListFields, parseListQuery, searchAny } from "../utils/listQuery";
import { CANDIDATE_LIST_ATTRIBUTES } from "../utils/listAttributes";
import { runInBackground } from "../utils/background";
import { normalizeNotesHistory } from "../utils/notesAndAttachments";
import { countSubmissionsBy } from "../utils/submissionCounts";
import type { Conditions } from "../types/records";
import { knownTo, lookedAfterBy, type Viewer } from "../access/viewer";
import { listFieldsFor, maySeePay } from "../access/payFields";

/** For a query by hand: leaves out what a candidate does for other companies. */
const onOwnJobs = ({ company }: Viewer) => `"job_id" IN (${ownedSql.jobs(company!)})`;

const candidateListFields = (viewer: Viewer): ListFields => ({
  candidate_id: { path: "candidate_id", filterable: false },
  name: { path: "first_name", sort: ["first_name", "last_name"], filterable: false },
  location: { path: "location" },
  experience: { path: "experience_years", filterable: false },
  availability_status: { path: "availability_status" },
  current_salary: { path: "current_salary", filterable: false },
  salary: { path: "expected_salary", filterable: false },
  submissions: {
    path: "id",
    sort: [
      literal(
        `(SELECT COUNT(*) FROM "submissions" WHERE "submissions"."candidate_id" = "Candidate"."id" AND ${onOwnJobs(viewer)})`,
      ),
    ],
    filterable: false,
  },
  rating: { path: "rating", filterable: false },
  updated_at: { path: "updated_at", filterable: false },
  created_at: { path: "created_at", filterable: false },
});

// What a row or result card shows of a candidate, with the latest first. Without a limit of their own, because
// then SQLite forgets the order. A function, because Sequelize changes the include objects it is given.
const candidateListIncludes = (): Includeable[] => [
  {
    model: User,
    as: "user",
    attributes: ["id", "email", "status", "created_at"],
  },
  {
    model: Experience,
    as: "experiences",
    attributes: ["id", "candidate_id", "job_title", "company_name", "start_date", "end_date", "is_current"],
    separate: true,
    order: [["start_date", "DESC"]],
  },
  {
    model: Education,
    as: "education",
    attributes: ["id", "candidate_id", "degree", "field_of_study", "institution_name", "start_date", "end_date"],
    separate: true,
    order: [["start_date", "DESC"]],
  },
  {
    model: CandidateSkill,
    as: "candidateSkills",
    attributes: ["id", "candidate_id", "skill_name", "category", "proficiency_level", "is_primary"],
    separate: true,
    order: [["is_primary", "DESC"]],
  },
];

/** Where candidates stand with us now. The cards and the list behind them both follow from here. */
const STAGES = ["active", "interviewing", "placed", "draft"] as const;
type Stage = (typeof STAGES)[number];
const isStage = (value: unknown): value is Stage => STAGES.includes(value as Stage);

const inStage = async (stage: Stage, viewer: Viewer): Promise<Conditions> => {
  if (stage === "interviewing") {
    const planned = await Interview.findAll({
      where: { status: "scheduled", scheduled_at: { [Op.gte]: new Date() } },
      attributes: ["id"],
      include: [
        { model: Submission, as: "submission", attributes: ["candidate_id"], where: knownTo(viewer, "job_id") },
      ],
    });
    return { id: { [Op.in]: planned.map(({ submission }) => submission!.candidate_id) } };
  }
  // Their resume had no email address, and nobody has added it yet.
  if (stage === "draft") return { user_id: { [Op.in]: literal("(SELECT id FROM users WHERE email IS NULL)") } };
  // Whoever works in a placement of ours. An offer isn't one yet, and one that ended isn't one any more.
  const working = literal(
    `(SELECT "candidate_id" FROM "placements" WHERE "status" = 'active' AND ${onOwnJobs(viewer)})`,
  );
  return { id: { [stage === "placed" ? Op.in : Op.notIn]: working } };
};

// Search candidates (for recruiters)
export const searchCandidates = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { search, location, skills, experience_min, experience_max, availability_status, stage } = req.query;

  const { salary_min, salary_max } = maySeePay(req.user!) ? req.query : {};

  if (req.query.facet) {
    const options = await getFacetOptions(
      Candidate,
      candidateListFields(req.user!),
      String(req.query.facet),
      findableCandidates(),
      [{ model: User, as: "user", attributes: [] }],
    );
    res.json({ success: true, data: { options } });
    return;
  }

  const { page, limit, offset, order, filterConditions } = parseListQuery(req.query, {
    fields: listFieldsFor(req.user!, candidateListFields(req.user!)),
  });

  // Build where conditions for candidates
  const candidateWhere: Conditions = {};
  const conditions: Conditions[] = [candidateWhere, findableCandidates(), ...filterConditions];

  // Search in name and bio
  if (search) {
    conditions.push(
      searchAny(search, ["first_name", "last_name", "candidate_id", "skills", "bio", "location", "user.email"]),
    );
  }

  // Location filter
  if (location) {
    candidateWhere.location = containing(String(location));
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

  if (isStage(stage)) conditions.push(await inStage(stage, req.user!));

  // Skills filter. A subquery rather than a join, so the candidate still comes
  // back with all their skills and is counted once.
  if (skills) {
    const names = (skills as string)
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (names.length > 0) {
      // The skill itself, or one word of a longer name: "abap" finds "SAP ABAP", and "java" not "JavaScript".
      const ways = names
        .flatMap((name) => [name, `${name} %`, `% ${name}`, `% ${name} %`, `${name}.%`])
        .map((way) => `LOWER("skill_name") LIKE ${sequelize.escape(way)}`)
        .join(" OR ");
      conditions.push({
        id: {
          [Op.in]: literal(`(SELECT "candidate_id" FROM "candidate_skills" WHERE ${ways})`),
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
    knownTo(req.user!, "job_id"),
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

  // The profile is for everyone in the company. What happened on a job, with its
  // notes and feedback, is for the recruiters on that job.
  const allSubmissions = await Submission.count({ where: { candidate_id: id, ...knownTo(req.user!, "job_id") } });
  const { rows: submissions, count: visibleSubmissions } = await Submission.findAndCountAll({
    where: { candidate_id: id },
    include: [
      {
        model: Job,
        as: "job",
        attributes: ["id", "job_id", "title", "company_name", "status"],
        where: jobStaffScope(req.user!),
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
    "salary_currency",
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

  await sequelize.transaction(async (transaction) => {
    await giveAddress(candidate, req.body.email, transaction);
    await candidate.update(updateData, { transaction });
    await updateCandidateParts(candidate, req.body, transaction);
  });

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

/** The cards above the list of candidates. Each one opens the list it counts. */
export const getCandidateStats = asyncHandler(async (req: AuthRequest, res: Response) => {
  const count = (where: Conditions) => Candidate.count({ where: { [Op.and]: [findableCandidates(), where] } });

  const [activeCount, placedCount, interviewingCount, draftCount, availableCount, totalSubmissions, rated] =
    await Promise.all([
      count(await inStage("active", req.user!)),
      count(await inStage("placed", req.user!)),
      count(await inStage("interviewing", req.user!)),
      count(await inStage("draft", req.user!)),
      count({ availability_status: "available" }),
      // The same as on the Submissions page.
      Submission.count({ include: [{ model: Job, as: "job", attributes: [], where: jobStaffScope(req.user!) }] }),
      Candidate.findOne({
        attributes: [[sequelize.fn("AVG", sequelize.col("rating")), "average"]],
        where: { rating: { [Op.ne]: null }, ...lookedAfterBy(req.user!) },
        raw: true,
      }) as unknown as Promise<{ average: number | string | null } | null>,
    ]);
  const avgRating = rated?.average != null ? Number(rated.average) : null;

  res.json({
    success: true,
    data: { activeCount, placedCount, interviewingCount, draftCount, availableCount, totalSubmissions, avgRating },
  });
});

// Create a new candidate profile (by recruiter)
export const createCandidate = asyncHandler(async (req: AuthRequest, res: Response) => {
  const candidate = await createCandidateFor(req.user!.userId, req.body);
  runInBackground("prepare candidate for AI search", () => prepareNewCandidate(req.user!.userId, candidate.id));

  const created = await Candidate.findByPk(candidate.id, {
    include: [{ model: User, as: "user", attributes: ["id", "email", "status", "created_at"] }],
  });

  logger.info(`Recruiter ${req.user?.userId} created candidate profile ${candidate.id}`);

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

// Upload + AI-parse a resume and create a full candidate record from it (recruiter-only)
/** What was read a moment ago, so that a person's answer to a question about it doesn't have the AI read it again. */
const justRead = new Map<string, ParsedResume>();
const REMEMBER_FOR = 10 * 60_000;

const readResumeFile = async (userId: string, { path, originalname }: Express.Multer.File): Promise<ParsedResume> => {
  const key = `${userId} ${originalname} ${createHash("sha256")
    .update(await fs.readFile(path))
    .digest("hex")}`;
  const known = justRead.get(key);
  if (known) return known;
  const parsed = await parseResume(userId, await materialOfFile(path));
  justRead.set(key, parsed);
  setTimeout(() => justRead.delete(key), REMEMBER_FOR).unref();
  return parsed;
};

/**
 * Creates a candidate from a resume. When somebody like this is here already, it
 * asks first: the answer is 409 with `similar`, and the app sends the file again
 * with `add_anyway` if it is another person. To replace a resume, see addCandidateResume.
 */
export const parseResumeAndCreateCandidate = asyncHandler(async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    throw createError("A resume file is required", 400);
  }

  const tempFilePath = req.file.path;
  const cleanupTempFile = () => fs.unlink(tempFilePath).catch(() => {});

  let parsed: ParsedResume;
  try {
    parsed = await readResumeFile(req.user!.userId, req.file);
  } catch (error) {
    await cleanupTempFile();
    throw error;
  }

  // Without an address it is a draft, until somebody adds one.
  const email = parsed.email ?? null;
  const existingUser = email && (await User.findOne({ where: { email } }));
  if (existingUser) {
    await cleanupTempFile();

    const existingCandidate = await Candidate.findOne({ where: { user_id: existingUser.id } });
    if (existingUser.role === "candidate" && !existingCandidate) throw createError(KNOWN_ELSEWHERE, 409);
    if (existingCandidate) {
      const isListed = await Candidate.count({
        where: { [Op.and]: [{ user_id: existingUser.id }, findableCandidates()] },
      });
      res.status(409).json({
        success: false,
        message: isListed
          ? `A candidate with the email address ${email} is here already.`
          : `Someone with the email address ${email} is known here, but hasn't confirmed the address yet. They appear in the list as soon as they do, or when a vendor submits them.`,
        data: {
          existing_candidate_id: existingCandidate.id,
          ...(isListed && { similar: await findSimilarCandidates(parsed), can_add: false }),
        },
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

  const similar = req.body.add_anyway === "true" ? [] : await findSimilarCandidates(parsed);
  if (similar.length > 0) {
    await cleanupTempFile();
    res.status(409).json({
      success: false,
      message: "This candidate may be here already.",
      data: { existing_candidate_id: null, similar, can_add: true },
    });
    return;
  }

  const nameParts = (parsed.name || email?.split("@")[0] || "Unnamed Candidate").trim().split(/\s+/);
  const [first_name] = nameParts;
  const last_name = nameParts.slice(1).join(" ") || undefined;

  // Recruiter-added candidates are activated immediately, same as createCandidate.
  const hashedPassword = await unknownPassword();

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
          bio: [parsed.summary, parsed.notice_period && `Notice period: ${parsed.notice_period}`]
            .filter(Boolean)
            .join("\n\n"),
          expected_salary: parsed.expected_salary,
          salary_currency: parsed.salary_currency,
          linkedin_url: parsed.linkedin_url,
          portfolio_url: parsed.portfolio_url,
          availability_status: "available",
          resume_added_at: new Date(),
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
        const isCurrent = !!exp.is_current && !sawCurrentRole;
        const { start_date, end_date } = parsePeriod(exp, isCurrent);
        if (!start_date || start_date > new Date()) continue;
        if (isCurrent) sawCurrentRole = true;

        await Experience.create(
          {
            candidate_id: candidate.id,
            job_title: exp.title,
            company_name: exp.employer,
            location: exp.location,
            start_date,
            end_date,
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
            ...parsePeriod(edu, isCurrent),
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

  logger.info(`Recruiter ${req.user?.userId} created candidate ${candidateId} via resume parsing`);
  runInBackground("prepare candidate for AI search", () => prepareNewCandidate(req.user!.userId, candidateId));

  res.status(201).json({
    success: true,
    message: email
      ? "Resume parsed and candidate created successfully"
      : "Draft created: the resume has no email address",
    data: {
      candidate: created,
      resume_url: uploaded.url,
      parsed,
    },
  });
});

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

const wordsOf = (text: string) =>
  Array.from(new Set(text.toLowerCase().split(/[^\p{L}\p{N}+#]+/u))).filter(
    (word) => word.length > 2 && !QUERY_STOPWORDS.has(word),
  );
const MOST_WORDS = 20;
/** How many profiles are compared by their words. */
const MOST_COMPARED = 500;

/** Candidates who share a word or a skill with what is asked for. This needs no AI. */
const findByWords = async (words: string[]): Promise<Matches> => {
  const wanted = words.slice(0, MOST_WORDS);
  if (wanted.length === 0) return { matches: [], skippedCount: 0 };
  const has = wanted.map(containing);
  const inJobs = wanted
    .map((word) => `LOWER("job_title") LIKE ${sequelize.escape(`%${word.toLowerCase()}%`)}`)
    .join(" OR ");
  const candidates = await Candidate.findAll({
    attributes: ["id"],
    where: {
      [Op.and]: [
        findableCandidates(),
        {
          [Op.or]: [
            ...["skills", "bio", "location"].flatMap((column) => has.map((match) => ({ [column]: match }))),
            { id: { [Op.in]: literal(`(SELECT "candidate_id" FROM "experiences" WHERE ${inJobs})`) } },
          ],
        },
      ],
    },
    order: [["updated_at", "DESC"]],
    limit: MOST_COMPARED,
  });
  return { matches: candidates.map(({ id }) => ({ id })), skippedCount: 0 };
};

/** The closest by meaning, or by words when the AI can't say. Then it says why, because such a list is a poorer one. */
const findWithFallback = async (find: () => Promise<Matches>, words: string[]) => {
  try {
    return { found: await find(), notice: null };
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    const { title, advice } = explainAi(error);
    return { found: await findByWords(words), notice: { title, advice } };
  }
};

type ScoredCandidate = CandidateProfile & { matchScore: number; matchReasoning?: string };

/** How many of the closest candidates an AI judges, one question each. The others keep the simple score. */
const JUDGED = 8;
/** More at once makes the AI service refuse some of them. */
const JUDGED_AT_ONCE = 4;
const MOST_MATCHES = 50;

/** Said where the AI could not judge someone, so that a low number isn't taken for its opinion. */
const NOT_JUDGED = "Not judged by AI. This score only compares the words and skills of the profile.";

interface Wanted {
  /** What the AI compares each candidate with. */
  text: string;
  /** For a job: the skills that it asks for. */
  skills?: string[];
  /** Whether it matters where someone lives. For a job it isn't for the AI to judge. */
  withPlace?: boolean;
  /** When the page needs the list. Whoever isn't judged by then keeps the simple score. */
  until: number;
}

/**
 * The candidates with a score, the best first. Everyone gets a simple one, from
 * how alike the texts are and which skills or words they share. The closest few
 * are then judged by the AI, whose score counts more.
 */
const scoreMatches = async (userId: string, { matches }: Matches, { text, skills = [], withPlace, until }: Wanted) => {
  const candidates = await Candidate.findAll({
    where: { id: matches.map(({ id }) => id) },
    include: candidateListIncludes(),
  });
  const likeness = new Map(matches.map((match) => [match.id, match.likeness]));
  const scored = candidates.map((candidate) => {
    const profile: CandidateProfile = candidate.toJSON();
    const alike = likeness.get(candidate.id);
    const words = keywordOverlapScore(text, aboutCandidate(profile, { withPlace }));
    const shared = skills.length ? skillOverlapScore(skills, skillNamesOf(profile)) : words;
    const weight = skills.length ? 0.7 : 0.4;
    // Without the AI only what they share counts.
    const simple = alike === undefined ? shared : weight * alike + (1 - weight) * shared;
    return { ...profile, matchScore: Math.round(simple * 100), matchReasoning: NOT_JUDGED } as ScoredCandidate;
  });
  const byScore = (one: ScoredCandidate, other: ScoredCandidate) => other.matchScore - one.matchScore;
  scored.sort(byScore);
  const isByWords = matches.every(({ likeness }) => likeness === undefined);
  if (isByWords)
    scored.splice(0, scored.length, ...scored.filter(({ matchScore }) => matchScore > 0).slice(0, MOST_MATCHES));

  let isOver = false;
  await mapLimited(scored.slice(0, JUDGED), JUDGED_AT_ONCE, async (candidate) => {
    if (isOver) return;
    try {
      const { score, reasoning } = await scoreFit(userId, text, aboutCandidate(candidate, { withPlace }), until);
      Object.assign(candidate, { matchScore: score, matchReasoning: reasoning });
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      // The next one would be refused for the same reason.
      isOver = !["refused", "unusable", "cut_off"].includes(error.problem);
    }
  });
  return scored.sort(byScore);
};

// Rank candidates by semantic similarity to a job (recruiter-only)
export const matchCandidatesForJob = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { userId } = req.user!;
  const job = await Job.findByPk(req.params.jobId);
  if (!job) {
    throw createError("Job not found", 404);
  }

  const until = answerBy();
  const jobSkills = [...(job.required_skills || []), ...(job.preferred_skills || [])];
  const { found, notice } = await findWithFallback(
    async () => findForJob(await searcherOf(userId), job, MOST_MATCHES),
    jobSkills.length > 0 ? jobSkills : wordsOf(job.title),
  );
  const candidates = await scoreMatches(userId, found, {
    text: aboutJob(job),
    skills: jobSkills,
    until,
  });

  res.json({
    success: true,
    data: {
      job: { id: job.id, job_id: job.job_id, title: job.title },
      candidates,
      skipped_count: found.skippedCount,
      notice,
    },
  });
});

// Rank candidates by semantic similarity to free-form text (AI-prompt search box, recruiter-only)
export const matchCandidatesByText = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { userId } = req.user!;
  const { text } = req.body;
  if (!text || typeof text !== "string" || !text.trim()) {
    throw createError("Search text is required", 400);
  }

  const until = answerBy();
  const { found, notice } = await findWithFallback(
    async () => findByText(await searcherOf(userId), text.trim(), MOST_MATCHES),
    wordsOf(text),
  );
  const candidates = await scoreMatches(userId, found, { text: text.trim(), withPlace: true, until });

  res.json({
    success: true,
    data: { candidates, skipped_count: found.skippedCount, notice },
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

  await addResume(candidate, req.file, { isMain: req.body.is_main === "true" });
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
