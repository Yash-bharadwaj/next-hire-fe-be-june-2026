import { Request, Response } from "express";
import { candidateOfLink } from "../automations/stopEmails";
import { asyncHandler, createError } from "../middleware/errorHandler";

const findByLink = async (req: Request) => {
  const candidate = await candidateOfLink(req.params.token);
  if (!candidate) throw createError("This link is not complete. Open it from the email again.", 404);
  return candidate;
};

/** Whether the candidate of this link gets automatic emails. Says nothing about who they are. */
export const getEmailChoice = asyncHandler(async (req: Request, res: Response) => {
  const { stopped_emails_at } = await findByLink(req);
  res.json({ success: true, data: { gets_emails: !stopped_emails_at } });
});

export const saveEmailChoice = asyncHandler(async (req: Request, res: Response) => {
  const candidate = await findByLink(req);
  const getsEmails = req.body.gets_emails === true;
  await candidate.update({ stopped_emails_at: getsEmails ? null : new Date() });
  res.json({ success: true, message: "Saved", data: { gets_emails: getsEmails } });
});
