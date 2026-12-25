import { Response } from "express";
import { testConnection, testService } from "../automations/connectionTest";
import { INTEGRATION_CATEGORIES } from "../automations/integrations";
import { listIntegrations, SERVICES } from "../automations/integrationStates";
import { AuthRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { AutomationConnection } from "../models";

export const getIntegrations = asyncHandler(async (req: AuthRequest, res: Response) => {
  const integrations = await listIntegrations(req.user!.userId);
  res.json({ success: true, data: { categories: INTEGRATION_CATEGORIES, integrations } });
});

/** A test that fails is still a good answer: it says what is wrong. */
export const testOneConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const connection = (await AutomationConnection.findByPk(req.params.id))!;
  const event = req.body?.event_type;
  res.json({ success: true, data: { test: await testConnection(connection, event ? String(event) : undefined) } });
});

export const testOneService = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { key } = req.params;
  if (!Object.prototype.hasOwnProperty.call(SERVICES, key)) throw createError("There is nothing to test here", 400);
  res.json({
    success: true,
    data: { test: await testService(key, req.user!.userId, SERVICES[key].isSetUp()) },
  });
});
