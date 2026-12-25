import { AuthenticatedRequest } from "../middleware/auth";
import { createError } from "../middleware/errorHandler";
import { Candidate } from "../models";

/** The candidate profile of the person who is signed in. */
export const ownCandidate = async (req: AuthenticatedRequest) => {
  if (!req.user) throw createError("User not authenticated", 401);
  const candidate = await Candidate.findOne({ where: { user_id: req.user.userId } });
  if (!candidate) throw createError("Candidate profile not found", 404);
  return candidate;
};
