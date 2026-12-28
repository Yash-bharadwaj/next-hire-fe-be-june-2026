import type { Response } from "express";
import { mayUse } from "../access/permissions";
import { saveDefaults } from "../ai/defaults";
import { tryFeature } from "../ai/examples";
import { describeAi, listChanges, reportUsage } from "../ai/page";
import {
  managerFor,
  refresh,
  removeKey,
  saveChoice,
  saveKey,
  saveLimits,
  savePrice,
  type ChoiceEdit,
} from "../ai/settings";
import type { FeatureKey, ProviderKey } from "../ai/types";
import type { AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";

const providerIn = ({ params }: AuthRequest) => params.provider as ProviderKey;
const featureIn = ({ params }: AuthRequest) => params.feature as FeatureKey;

/** The whole page. What a manager also sees comes along only for a manager. */
export const getAi = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { company, viewer } = await managerFor(req.user!);
  const ai = await describeAi(company, viewer.userId, mayUse(viewer, "ai.manage"));
  res.json({ success: true, data: { ai } });
});

export const putKey = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { key, password, time_zone } = req.body;
  await saveKey(await managerFor(req.user!), providerIn(req), { key, password, time_zone });
  res.json({ success: true, message: "Key saved" });
});

export const deleteKey = asyncHandler(async (req: AuthRequest, res: Response) => {
  await removeKey(await managerFor(req.user!), providerIn(req), req.body.password);
  res.json({ success: true, message: "Key removed" });
});

/** A key that doesn't work is still a good answer: it says what is wrong. */
export const loadModels = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: await refresh(await managerFor(req.user!), providerIn(req)) });
});

export const putPrice = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { model, input, output } = req.body;
  await savePrice(await managerFor(req.user!), { model, input, output });
  res.json({ success: true, message: "Price saved" });
});

export const putChoice = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { is_on, model, backup, longest_answer, month_tokens, month_cost, others } = req.body;
  const edit: ChoiceEdit = {
    is_on,
    model,
    backup: backup ?? null,
    longest_answer,
    month_tokens: month_tokens ?? null,
    month_cost: month_cost ?? null,
    others: others ?? [],
  };
  await saveChoice(await managerFor(req.user!), featureIn(req), edit);
  res.json({ success: true, message: "Changes saved" });
});

export const putDefaults = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { model, backup, exceptions, search_model } = req.body;
  await saveDefaults(await managerFor(req.user!), {
    model,
    backup: backup ?? null,
    exceptions: exceptions ?? {},
    search_model: search_model ?? null,
  });
  res.json({ success: true, message: "Changes saved" });
});

export const putLimits = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { month_tokens, month_cost, day_tokens, day_cost, person_tokens, person_cost, time_zone } = req.body;
  await saveLimits(await managerFor(req.user!), {
    month_tokens: month_tokens ?? null,
    month_cost: month_cost ?? null,
    day_tokens: day_tokens ?? null,
    day_cost: day_cost ?? null,
    person_tokens: person_tokens ?? null,
    person_cost: person_cost ?? null,
    time_zone,
  });
  res.json({ success: true, message: "Limits saved" });
});

export const tryOne = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { company, viewer } = await managerFor(req.user!);
  res.json({ success: true, data: { example: await tryFeature(company, viewer.userId, featureIn(req)) } });
});

export const getUsage = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { company } = await managerFor(req.user!);
  const month = req.query.month ? String(req.query.month) : undefined;
  res.json({ success: true, data: { usage: await reportUsage(company, month) } });
});

export const getChanges = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { company } = await managerFor(req.user!);
  res.json({ success: true, data: { changes: await listChanges(company) } });
});
