import type { Response } from "express";
import type { AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { changeCompany, listCompanies, movePerson } from "../services/companyList";

export const getCompanies = asyncHandler(async (_req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { companies: await listCompanies() } });
});

export const putCompany = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { name, owner_id, may_use_our_key, our_key_limit } = req.body;
  await changeCompany(req.user!, req.params.id, {
    name,
    owner_id: owner_id ?? null,
    may_use_our_key,
    our_key_limit: our_key_limit ?? null,
  });
  res.json({ success: true, message: "Changes saved" });
});

export const addToCompany = asyncHandler(async (req: AuthRequest, res: Response) => {
  await movePerson(req.user!, req.params.id, req.body.user_id);
  res.json({ success: true, message: "User moved" });
});
