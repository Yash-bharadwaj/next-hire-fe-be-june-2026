import { Request, Response } from "express";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { Job, Submission, type CalendarLink } from "../models";
import { connectAccount, disconnectAccount, startSignIn } from "../services/calendar/accounts";
import { findBusyTimes } from "../services/calendar/busyTimes";
import { syncInterviewsOf } from "../services/calendar/interviews";
import { findLink, linkAt, readLink, removeLink, replaceLink } from "../services/calendar/link";
import { apiAddress } from "../utils/apiAddress";
import { runInBackground } from "../utils/background";
import { JOB_STAFF_FIELDS } from "../utils/jobPermissions";

/** A person's own calendar: Google Calendar, or any that reads their private link. */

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

const showLink = (req: AuthRequest, link: CalendarLink | null) => ({
  url: link && linkAt(apiAddress(req, "calendar-feed"), link),
});

export const getLink = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: showLink(req, await findLink(req.user!.userId)) });
});

export const createLink = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.status(201).json({ success: true, data: showLink(req, await replaceLink(req.user!.userId)) });
});

export const deleteLink = asyncHandler(async (req: AuthRequest, res: Response) => {
  await removeLink(req.user!.userId);
  res.json({ success: true, message: "Calendar link turned off" });
});

/** The interviews of whoever the address belongs to, for their calendar. */
export const getFeed = asyncHandler(async (req: Request, res: Response) => {
  const calendar = await readLink(req.params.file.replace(/\.ics$/, ""));
  if (!calendar) throw createError("This calendar link is no longer in use", 404);
  res.set("Cache-Control", "private, no-store").type("text/calendar; charset=utf-8").send(calendar);
});

const LONGEST = 3 * 86_400_000;

/**
 * When an interviewer is busy, but not with what. Their Google Calendar only
 * counts for themselves and for those who work on the same job.
 */
export const getBusyTimes = asyncHandler(async (req: AuthRequest, res: Response) => {
  const me = req.user!.userId;
  const interviewer = String(req.query.interviewer_id || me);
  const [from, to] = [new Date(String(req.query.from)), new Date(String(req.query.to))];
  if (!(to > from) || to.getTime() - from.getTime() > LONGEST) throw createError("Choose up to three days", 400);
  const submission = await Submission.findByPk(req.params.id, {
    attributes: ["id"],
    include: [{ model: Job, as: "job", attributes: ["id", ...JOB_STAFF_FIELDS] }],
  });
  const mayAskGoogle = interviewer === me || JOB_STAFF_FIELDS.some((field) => submission?.job?.[field] === interviewer);
  const busy = await findBusyTimes(interviewer, from, to, req.params.id, mayAskGoogle);
  res.json({ success: true, data: { busy } });
});
