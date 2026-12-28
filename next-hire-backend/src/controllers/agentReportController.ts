import { Response } from "express";
import { isReady } from "../ai/choices";
import { askAbout, reportsAbout } from "../automations/agentReports";
import type { AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { companyOf } from "../services/companies";

/** What the person's agents found out about a client, and whether they can be asked again. */
export const getAgentReports = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { userId } = req.user!;
  const [reports, canUseAi] = await Promise.all([
    reportsAbout(userId, req.params.id),
    companyOf(userId).then((company) => isReady(company, "agents")),
  ]);
  res.json({ success: true, data: { reports, can_use_ai: canUseAi } });
});

export const askAgentAbout = asyncHandler(async (req: AuthRequest, res: Response) => {
  const report = await askAbout(req.user!.userId, req.params.id, req.params.agentId);
  res.json({ success: true, data: { report } });
});
