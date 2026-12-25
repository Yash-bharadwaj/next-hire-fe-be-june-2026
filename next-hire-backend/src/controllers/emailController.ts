import { Response } from "express";
import { col, fn, literal, Op } from "sequelize";
import type { AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { Job, SentEmail, Submission } from "../models";
import { draftFor, readReceiver, sendWritten, whyNot, writeWithAi } from "../services/candidateEmails";
import type { Conditions } from "../types/records";
import { buildPagination, parsePaging, searchAny } from "../utils/listQuery";
import { zoneOf } from "../utils/timeZone";

/** What each folder shows. An archived email is only in the archive. */
const FOLDERS = {
  sent: `"problem" IS NULL AND NOT "is_archived"`,
  failed: `"problem" IS NOT NULL AND NOT "is_archived"`,
  starred: `"is_starred" AND NOT "is_archived"`,
  archived: `"is_archived"`,
};
export const EMAIL_FOLDERS = Object.keys(FOLDERS) as (keyof typeof FOLDERS)[];

const countFolders = async (ownerId: string) => {
  const counts = await SentEmail.findOne({
    where: { owner_id: ownerId },
    attributes: EMAIL_FOLDERS.map((name) => [fn("COUNT", literal(`CASE WHEN ${FOLDERS[name]} THEN 1 END`)), name]) as [
      ReturnType<typeof fn>,
      string,
    ][],
    raw: true,
  });
  const values = counts as unknown as Record<string, number | string> | null;
  return Object.fromEntries(EMAIL_FOLDERS.map((name) => [name, Number(values?.[name] ?? 0)]));
};

/** The emails that went to candidates in this person's name, newest first. */
export const listEmails = asyncHandler(async (req: AuthRequest, res: Response) => {
  const owner_id = req.user!.userId;
  const { folder = "sent", source, search } = req.query;
  const { page, limit, offset } = parsePaging(req.query, 25);
  const where: Conditions[] = [
    { owner_id },
    literal(FOLDERS[folder as keyof typeof FOLDERS].replace(/"(\w+)"/g, `"SentEmail"."$1"`)) as unknown as Conditions,
    ...(source ? [{ source: String(source) }] : []),
    ...(search ? [searchAny(search, ["subject", "text", "receiver", "receiver_name"])] : []),
  ];
  const [{ count, rows }, folders] = await Promise.all([
    SentEmail.findAndCountAll({
      where: { [Op.and]: where },
      include: [
        {
          model: Submission,
          as: "submission",
          attributes: ["id"],
          include: [{ model: Job, as: "job", attributes: ["title"] }],
        },
      ],
      order: [
        [col("SentEmail.created_at"), "DESC"],
        ["id", "ASC"],
      ],
      limit,
      offset,
    }),
    countFolders(owner_id),
  ]);
  res.json({
    success: true,
    data: {
      sent_emails: rows.map((row) => {
        const {
          submission,
          problem,
          owner_id: _owner,
          ...email
        } = row.toJSON() as SentEmail & { submission?: Submission };
        return { ...email, job_title: submission?.job?.title ?? null, problem: whyNot(problem) };
      }),
      folders,
      pagination: buildPagination(count, page, limit),
    },
  });
});

/** Whom an email to this candidate would reach, and what it can be about. */
export const getReceiver = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { receiver: await readReceiver(req.user!.userId, req.params.candidateId) } });
});

/** An email template filled for this candidate. Nothing is sent. */
export const draftEmail = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { template_id, candidate_id: candidateId, submission_id: submissionId } = req.body;
  const draft = await draftFor(req.user!.userId, template_id, { candidateId, submissionId }, zoneOf(req));
  res.json({ success: true, data: { draft } });
});

/** A first version by the AI, from a few words. Nothing is sent. */
export const draftEmailWithAi = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { candidate_id: candidateId, submission_id: submissionId, wish } = req.body;
  const draft = await writeWithAi(req.user!.userId, { candidateId, submissionId }, wish);
  res.json({ success: true, data: { draft } });
});

export const sendWrittenEmail = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { candidate_id: candidateId, submission_id: submissionId, subject, text } = req.body;
  const name = await sendWritten(req.user!.userId, { candidateId, submissionId }, { subject, text });
  res.status(201).json({ success: true, message: `Email sent to ${name}` });
});

/** Stars or archives an email, or takes that back. */
export const updateEmail = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { is_starred, is_archived } = req.body;
  const email = (await SentEmail.findByPk(req.params.emailId, { attributes: ["id"] }))!;
  await email.update({
    ...(is_starred !== undefined && { is_starred }),
    ...(is_archived !== undefined && { is_archived }),
  });
  res.json({ success: true, message: "Email updated" });
});
