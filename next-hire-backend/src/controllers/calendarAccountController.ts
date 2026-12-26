import { Response } from "express";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { Job, Submission } from "../models";
import { busyTimesOf, connectAccount, disconnectAccount, startSignIn } from "../services/calendar/accounts";
import { syncInterviewsOf } from "../services/calendar/interviews";
import { runInBackground } from "../utils/background";
import { isJobStaff, JOB_STAFF_FIELDS } from "../utils/jobPermissions";

/** A person's own Google Calendar. */

export const startConnecting = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { url: await startSignIn(req.user!.userId) } });
});

export const finishConnecting = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { userId } = req.user!;
  const { email } = await connectAccount(userId, String(req.body.code), String(req.body.state));
  runInBackground("calendar", () => syncInterviewsOf(userId));
  res.json({ success: true, data: { email } });
});

export const disconnect = asyncHandler(async (req: AuthRequest, res: Response) => {
  await disconnectAccount(req.user!.userId);
  res.json({ success: true, message: "Google Calendar disconnected" });
});

const LONGEST = 3 * 86_400_000;

/**
 * When an interviewer is busy, but not with what. Only for the person
 * themselves and for those who work on the same job.
 */
export const getBusyTimes = asyncHandler(async (req: AuthRequest, res: Response) => {
  const me = req.user!.userId;
  const interviewer = String(req.query.interviewer_id || me);
  const [from, to] = [new Date(String(req.query.from)), new Date(String(req.query.to))];
  if (!(to > from) || to.getTime() - from.getTime() > LONGEST) throw createError("Choose up to three days", 400);
  if (interviewer !== me) {
    const submission = await Submission.findByPk(req.params.id, {
      attributes: ["id"],
      include: [{ model: Job, as: "job", attributes: [...JOB_STAFF_FIELDS] }],
    });
    if (!isJobStaff(submission?.job, interviewer)) return res.json({ success: true, data: { busy: null } });
  }
  res.json({ success: true, data: { busy: (await busyTimesOf(interviewer, from, to)) ?? null } });
});
