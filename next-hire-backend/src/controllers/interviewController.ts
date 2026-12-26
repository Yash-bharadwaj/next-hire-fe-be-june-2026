import { Response } from "express";
import { literal, Op } from "sequelize";
import {
  Interview,
  Submission,
  Job,
  Candidate,
  User,
  Recruiter,
  BusinessPartner,
  BusinessPartnerContact,
  Experience,
  Education,
  CandidateSkill,
} from "../models";
import { interviewScope } from "../utils/jobPermissions";
import { sequelize } from "../config/database";
import { saveScheduledInterview } from "../services/hiringService";
import {
  emailInterview,
  emailInterviewLater,
  findInterview,
  invitationOf,
  isStillPlanned,
  occasionOf,
} from "../services/interviewEmails";
import { inviteTeamLater } from "../services/teamInvitations";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { AuthRequest } from "../middleware/auth";
import { runInBackground } from "../utils/background";
import { isTimeZone, zoneOf } from "../utils/timeZone";
import { findTeamMember } from "../automations/people";
import { scoreJobFit } from "../services/aiParsingService";
import { buildCandidateProfileText, buildJobEmbeddingText } from "./candidateSearchController";
import {
  normalizeNotesHistory,
  normalizeAttachments,
  prepareNotesAndAttachmentsForResponse as prepareInterviewForResponse,
} from "../utils/notesAndAttachments";
import { createNoteHandlers } from "../utils/noteHandlers";
import { buildPagination, parsePaging, searchAny } from "../utils/listQuery";
import type { Conditions, IncludeOptions, CountRow } from "../types/records";
import { openWorkAsked } from "../services/team/openWork";

// Get interviews (role-based access)
export const getInterviews = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;
  const userRole = req.user?.role;

  const { status, interview_type, date_from, date_to, search, submission_id } = req.query;

  const { page, limit, offset } = parsePaging(req.query, 20);

  // Build where conditions
  const whereConditions: Conditions = {};

  if (status) {
    whereConditions.status = status;
  }

  if (interview_type) {
    whereConditions.interview_type = interview_type;
  }

  if (submission_id) {
    whereConditions.submission_id = submission_id;
  }

  if (date_from && date_to) {
    whereConditions.scheduled_at = {
      [Op.between]: [new Date(date_from as string), new Date(date_to as string)],
    };
  } else if (date_from) {
    whereConditions.scheduled_at = {
      [Op.gte]: new Date(date_from as string),
    };
  } else if (date_to) {
    whereConditions.scheduled_at = {
      [Op.lte]: new Date(date_to as string),
    };
  }

  // Role-based filtering
  const andConditions: Conditions[] = openWorkAsked(req, "interviews");
  if (userRole === "recruiter") {
    andConditions.push(interviewScope(req.user!));
  } else if (userRole === "candidate") {
    // Candidates see their own interviews
    whereConditions["$submission.candidate.user_id$"] = userId;
  } else {
    throw createError("Access denied", 403);
  }

  const includeConditions: IncludeOptions[] = [
    {
      model: Submission,
      as: "submission",
      attributes: ["id", "submission_id", "job_id", "candidate_id", "status", "ai_score", "submitted_at"],
      include: [
        {
          model: Job,
          as: "job",
          attributes: ["id", "job_id", "title", "company_name"],
        },
        {
          model: Candidate,
          as: "candidate",
          attributes: ["id", "first_name", "last_name", "phone"],
          include: [
            {
              model: User,
              as: "user",
              attributes: ["id", "email"],
            },
          ],
        },
      ],
    },
    {
      model: User,
      as: "interviewer",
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
    {
      model: User,
      as: "creator",
      attributes: ["id", "email"],
      include: [
        {
          model: Recruiter,
          as: "recruiterProfile",
          attributes: ["first_name", "last_name"],
          required: false,
        },
      ],
    },
  ];

  // Add search functionality
  if (search) {
    andConditions.push(
      searchAny(search, [
        "submission.job.title",
        "submission.candidate.first_name",
        "submission.candidate.last_name",
        "submission.candidate.user.email",
      ]),
    );
  }

  if (andConditions.length > 0) {
    whereConditions[Op.and] = andConditions;
  }

  const now = sequelize.escape(new Date());
  const { count, rows: interviews } = await Interview.findAndCountAll({
    where: whereConditions,
    include: includeConditions,
    // The next one first, then the past ones from the newest back.
    order: [
      [literal(`CASE WHEN "Interview"."scheduled_at" >= ${now} THEN 0 ELSE 1 END`), "ASC"],
      [literal(`CASE WHEN "Interview"."scheduled_at" >= ${now} THEN "Interview"."scheduled_at" END`), "ASC"],
      ["scheduled_at", "DESC"],
    ],
    limit,
    offset,
  });

  // The page groups interviews under their job. A job's interviews can span
  // several pages, so its totals are counted here rather than from the rows.
  const jobIds = [...new Set(interviews.map((interview) => interview.submission?.job_id).filter(Boolean))];
  const countWhere: Conditions = { "$submission.job_id$": { [Op.in]: jobIds } };
  if (status) countWhere.status = status;
  if (interview_type) countWhere.interview_type = interview_type;
  if (userRole === "candidate") countWhere["$submission.candidate.user_id$"] = userId;
  const countRows = (jobIds.length
    ? await Interview.findAll({
        attributes: [
          "status",
          [sequelize.col("submission.job_id"), "job_id"],
          [sequelize.fn("COUNT", sequelize.col("Interview.id")), "count"],
        ],
        where: countWhere,
        include: [
          {
            model: Submission,
            as: "submission",
            attributes: [],
            include: [{ model: Candidate, as: "candidate", attributes: [] }],
          },
        ],
        group: ["Interview.status", "submission.job_id"],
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
      statusCountsByJob,
      interviews: await Promise.all(interviews.map((i) => prepareInterviewForResponse(i))),
      pagination: buildPagination(count, page, limit),
    },
  });
});

// Get single interview (role-aware)
export const getInterviewById = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;
  const userRole = req.user?.role;
  const { id } = req.params;

  if (!userRole || !userId) {
    throw createError("Unauthorized", 401);
  }

  const interview = await Interview.findByPk(id, {
    include: [
      {
        model: Submission,
        as: "submission",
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
              "bill_rate_min",
              "bill_rate_max",
              "created_by",
              "assigned_to",
              "primary_recruiter_id",
              "account_manager_id",
            ],
            include: [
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
              "user_id",
              "location",
              "experience_years",
              "skills",
              "linkedin_url",
              "portfolio_url",
              "resume_url",
              "current_salary",
              "expected_salary",
              "salary_currency",
            ],
            include: [{ model: User, as: "user", attributes: ["id", "email"] }],
          },
        ],
      },
      {
        model: User,
        as: "interviewer",
        attributes: ["id", "email"],
        include: [
          {
            model: Recruiter,
            as: "recruiterProfile",
            attributes: ["first_name", "last_name"],
            required: false,
          },
        ],
      },
      {
        model: User,
        as: "creator",
        attributes: ["id", "email"],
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

  if (!interview) {
    throw createError("Interview not found", 404);
  }

  // One-time migration: persist normalized notes/attachments so legacy
  // entries (created before richer fields existed) get a stable id from
  // here on, instead of a fresh random one on every read.
  const normalizedNotes = await normalizeNotesHistory(interview.notes_history);
  const normalizedAttachments = normalizeAttachments(interview.attachments);
  if (
    JSON.stringify(normalizedNotes) !== JSON.stringify(interview.notes_history) ||
    JSON.stringify(normalizedAttachments) !== JSON.stringify(interview.attachments)
  ) {
    await interview.update({ notes_history: normalizedNotes, attachments: normalizedAttachments });
  }

  const responseInterview = interview.toJSON() as Partial<Interview>;
  responseInterview.notes_history = normalizedNotes;
  responseInterview.attachments = normalizedAttachments;

  res.json({
    success: true,
    data: { interview: responseInterview },
  });
});

// Create interview (recruiters only)
export const createInterview = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;

  const {
    submission_id,
    interview_type,
    scheduled_at,
    duration_minutes,
    location,
    meeting_link,
    interviewer_id,
    notes,
  } = req.body;

  // Verify submission exists and recruiter has access
  const submission = await Submission.findByPk(submission_id, {
    include: [
      {
        model: Job,
        as: "job",
      },
      {
        model: Candidate,
        as: "candidate",
        attributes: ["id"],
        include: [{ model: User, as: "user", attributes: ["id", "email"] }],
      },
    ],
  });

  if (!submission) {
    throw createError("Submission not found", 404);
  }

  const { interview, before } = await saveScheduledInterview(
    submission,
    {
      interviewer_id,
      interview_type,
      scheduled_at,
      duration_minutes,
      location,
      meeting_link,
      notes,
    },
    userId!,
    { replace: req.body.replace === true, timeZone: zoneOf(req) },
  );

  // Fetch created interview with associations
  const createdInterview = await Interview.findByPk(interview.id, {
    include: [
      {
        model: Submission,
        as: "submission",
        include: [
          {
            model: Job,
            as: "job",
            attributes: ["id", "job_id", "title", "company_name"],
          },
          {
            model: Candidate,
            as: "candidate",
            attributes: ["id", "first_name", "last_name", "phone"],
          },
        ],
      },
      {
        model: User,
        as: "interviewer",
        attributes: ["id", "email"],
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

  const isNew = !before;
  emailInterviewLater(interview.id, isNew ? "scheduled" : "moved", zoneOf(req), userId);
  inviteTeamLater({ before, after: interview }, zoneOf(req), userId);

  res.status(isNew ? 201 : 200).json({
    success: true,
    data: { interview: createdInterview },
    message: isNew ? "Interview scheduled" : "This submission's interview was moved",
  });
});

// Send a reminder email to the candidate about an upcoming interview
export const sendInterviewReminder = asyncHandler(async (req: AuthRequest, res: Response) => {
  const interview = await findInterview(req.params.id);
  if (!interview) {
    throw createError("Interview not found", 404);
  }
  if (interview.status !== "scheduled") {
    throw createError("Reminders can only be sent for scheduled interviews", 400);
  }
  const address = interview.submission?.candidate?.user?.email;
  if (!address) {
    throw createError("Candidate does not have an email on file", 400);
  }
  if (!(await emailInterview(interview, "reminder", zoneOf(req), await findTeamMember(req.user!.userId)))) {
    throw createError("Failed to send reminder email", 502);
  }
  res.json({ success: true, message: `Reminder sent to ${address}` });
});

/** The interview as a file for the person's own calendar. */
export const getInterviewCalendar = asyncHandler(async (req: AuthRequest, res: Response) => {
  const interview = await findInterview(req.params.id);
  const timeZone = isTimeZone(req.query.time_zone) ? req.query.time_zone : undefined;
  const file = interview && invitationOf(interview, { isCancelled: false, isForGuest: false, timeZone });
  if (!file) throw createError("Only a planned interview can go into a calendar", 409);
  res
    .type("text/calendar; charset=utf-8")
    .attachment(`${interview.interview_id || "interview"}.ics`)
    .send(file.content);
});

// Update interview
export const updateInterview = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const userRole = req.user?.role;

  const interview = await Interview.findByPk(id, {
    include: [
      {
        model: Submission,
        as: "submission",
        include: [
          {
            model: Job,
            as: "job",
          },
          {
            model: Candidate,
            as: "candidate",
            attributes: ["id", "user_id"],
          },
        ],
      },
    ],
  });

  if (!interview) {
    throw createError("Interview not found", 404);
  }

  if (userRole === "candidate") {
    // Candidates can only update certain fields
    const allowedFields = ["notes"];
    const updateFields = Object.keys(req.body);
    const hasDisallowedFields = updateFields.some((field) => !allowedFields.includes(field));

    if (hasDisallowedFields) {
      throw createError("Candidates can only update notes", 403);
    }
  }

  const {
    interview_type,
    scheduled_at,
    duration_minutes,
    location,
    meeting_link,
    interviewer_id,
    notes,
    status,
    feedback,
    rating,
  } = req.body;

  const before = interview.get({ plain: true }) as Interview;
  await interview.update({
    interview_type: interview_type || interview.interview_type,
    scheduled_at: scheduled_at ? new Date(scheduled_at) : interview.scheduled_at,
    duration_minutes: duration_minutes !== undefined ? duration_minutes : interview.duration_minutes,
    location: location !== undefined ? location : interview.location,
    meeting_link: meeting_link !== undefined ? meeting_link : interview.meeting_link,
    interviewer_id: interviewer_id !== undefined ? interviewer_id : interview.interviewer_id,
    notes: notes !== undefined ? notes : interview.notes,
    status: status || interview.status,
    feedback: feedback !== undefined ? feedback : interview.feedback,
    rating: rating !== undefined ? rating : interview.rating,
  });

  const occasion = occasionOf(before, interview);
  if (occasion) emailInterviewLater(interview.id, occasion, zoneOf(req), req.user?.userId);
  inviteTeamLater({ before, after: interview }, zoneOf(req), req.user?.userId);

  // Update submission status based on interview status
  if (status === "completed" && interview.submission) {
    await interview.submission.update({ status: "interviewed" });
  }

  // Fetch updated interview
  const updatedInterview = await Interview.findByPk(interview.id, {
    include: [
      {
        model: Submission,
        as: "submission",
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
      },
      {
        model: User,
        as: "interviewer",
        attributes: ["id", "email"],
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

  res.json({
    success: true,
    data: { interview: updatedInterview },
    message: "Interview updated successfully",
  });
});

const interviewNoteHandlers = createNoteHandlers<Interview>({
  entityLabel: "interview",
  mirrorToNotesField: true,
  findRecord: (id) => Interview.findByPk(id),
});

export const addInterviewNote = interviewNoteHandlers.addNote;
export const updateInterviewNote = interviewNoteHandlers.updateNote;
export const deleteInterviewNote = interviewNoteHandlers.deleteNote;
export const addInterviewAttachment = interviewNoteHandlers.addAttachment;

// "Assign to AI Agent" - have Gemini (re-)evaluate this candidate against the
// job and persist the result as the submission's real ai_score, the same
// scoring path Manual Search uses (buildJobEmbeddingText/buildCandidateProfileText
// + scoreJobFit), so this is never a fabricated number.
export const assignInterviewAiAgent = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  const interview = await Interview.findByPk(id, {
    include: [
      {
        model: Submission,
        as: "submission",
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
      },
    ],
  });

  if (!interview) {
    throw createError("Interview not found", 404);
  }

  const job = interview.submission?.job;
  const candidate = interview.submission?.candidate;
  if (!job || !candidate) {
    throw createError("Job or candidate information is missing for this interview", 400);
  }

  const result = await scoreJobFit(buildJobEmbeddingText(job), buildCandidateProfileText(candidate.toJSON()));
  if (!result) {
    throw createError("AI scoring is temporarily unavailable. Please try again later.", 503);
  }

  await interview.submission!.update({ ai_score: Math.round(result.score) });

  res.json({
    success: true,
    message: `AI agent scored this candidate at ${Math.round(result.score)}%`,
    data: { ai_score: Math.round(result.score), reasoning: result.reasoning },
  });
});

// Delete interview (recruiters only)
export const deleteInterview = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  const interview = await Interview.findByPk(id, {
    include: [
      {
        model: Submission,
        as: "submission",
        include: [
          {
            model: Job,
            as: "job",
          },
        ],
      },
    ],
  });

  if (!interview) {
    throw createError("Interview not found", 404);
  }

  // Read before it is gone, and told after.
  const planned = isStillPlanned(interview) ? await findInterview(id) : null;
  await interview.destroy();
  if (planned) {
    const sender = await findTeamMember(req.user!.userId);
    runInBackground("interview email", () => emailInterview(planned, "cancelled", zoneOf(req), sender));
    inviteTeamLater({ before: planned }, zoneOf(req), req.user!.userId);
  }

  res.json({
    success: true,
    message: "Interview deleted successfully",
  });
});

// Get interview statistics
export const getInterviewStats = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;
  const userRole = req.user?.role;

  // Same visibility as the interview list.
  let where: Conditions = {};
  const include: IncludeOptions = { model: Submission, as: "submission", attributes: [], required: true };
  if (userRole === "recruiter") {
    include.include = [{ model: Job, as: "job", attributes: [], required: true }];
    where = interviewScope(req.user!);
  } else if (userRole === "candidate") {
    include.include = [
      { model: Candidate, as: "candidate", attributes: [], required: true, where: { user_id: userId } },
    ];
  } else {
    throw createError("Access denied", 403);
  }

  const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const [statusRows, upcomingInterviews, jobRows] = await Promise.all([
    Interview.findAll({
      attributes: ["status", [sequelize.fn("COUNT", sequelize.col("Interview.id")), "count"]],
      where,
      include: [include],
      group: ["Interview.status"],
      raw: true,
    }),
    Interview.count({
      where: { ...where, status: "scheduled", scheduled_at: { [Op.between]: [new Date(), nextWeek] } },
      include: [include],
    }),
    Interview.findAll({
      attributes: [[sequelize.fn("COUNT", sequelize.fn("DISTINCT", sequelize.col("submission.job_id"))), "count"]],
      where,
      include: [include],
      raw: true,
    }),
  ]);

  const byStatus: Record<string, number> = Object.fromEntries(
    (statusRows as unknown as CountRow<"status">[]).map((row) => [row.status, Number(row.count)]),
  );

  res.json({
    success: true,
    data: {
      totalInterviews: Object.values(byStatus).reduce((sum, count) => sum + count, 0),
      upcomingInterviews,
      jobCount: Number((jobRows as unknown as CountRow[])[0]?.count ?? 0),
      byStatus,
    },
  });
});
