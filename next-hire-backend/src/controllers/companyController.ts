import type { Response } from "express";
import type { AuthRequest } from "../middleware/auth";
import { acrossCompanies } from "../config/company";
import { asyncHandler } from "../middleware/errorHandler";
import { changeCompany, listCompanies, movePerson } from "../services/companyList";
import { listPlacementTypes, savePlacementTypes } from "../services/placementTypes";
import { changeOwnCompany, getOwnCompany } from "../services/companyProfile";

/** Here whoever runs the app looks after all companies, and not only after their own. */
const ofAllCompanies = (handler: (req: AuthRequest, res: Response) => Promise<void>) =>
  asyncHandler((req: AuthRequest, res: Response) => acrossCompanies(() => handler(req, res)));

export const getCompanies = ofAllCompanies(async (_req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { companies: await listCompanies() } });
});

export const putCompany = ofAllCompanies(async (req: AuthRequest, res: Response) => {
  const { name, owner_id, may_use_our_key, our_key_limit } = req.body;
  await changeCompany(req.user!, req.params.id, {
    name,
    owner_id: owner_id ?? null,
    may_use_our_key,
    our_key_limit: our_key_limit ?? null,
  });
  res.json({ success: true, message: "Changes saved" });
});

export const addToCompany = ofAllCompanies(async (req: AuthRequest, res: Response) => {
  await movePerson(req.user!, req.params.id, req.body.user_id);
  res.json({ success: true, message: "User moved" });
});

/** The kinds of employment that a placement can have. Everyone who works with placements needs them. */
export const getPlacementTypes = asyncHandler(async (_req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { placement_types: await listPlacementTypes() } });
});

export const putPlacementTypes = asyncHandler(async (req: AuthRequest, res: Response) => {
  const placement_types = await savePlacementTypes(req.body.placement_types);
  res.json({ success: true, message: "Placement types saved", data: { placement_types } });
});

export const getOwn = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { company: await getOwnCompany(req.user!) } });
});

export const putOwn = asyncHandler(async (req: AuthRequest, res: Response) => {
  const company = await changeOwnCompany(req.user!, req.body);
  res.json({ success: true, message: "Changes saved", data: { company } });
});
