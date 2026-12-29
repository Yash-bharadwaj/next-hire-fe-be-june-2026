import { Response } from "express";
import { isReady } from "../ai/choices";
import { askAbout, reportsAbout, type About } from "../automations/agentReports";
import type { AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { companyOf } from "../services/companies";

const aboutOf = ({ params }: AuthRequest) => ({ module: params.module, record_id: params.recordId }) as About;

/** The person's agents for a record, what they said about it, and whether they can be asked now. */
export const getAgentReports = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { userId } = req.user!;
  const [reports, canUseAi] = await Promise.all([
    reportsAbout(userId, aboutOf(req)),
    companyOf(userId).then((company) => isReady(company, "agents")),
  ]);
  res.json({ success: true, data: { reports, can_use_ai: canUseAi } });
});

export const askAgentAbout = asyncHandler(async (req: AuthRequest, res: Response) => {
  const report = await askAbout(req.user!.userId, aboutOf(req), req.params.agentId);
  res.json({ success: true, data: { report } });
});
