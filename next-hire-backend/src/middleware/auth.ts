import { Request, Response, NextFunction } from "express";
import type { RecordRule } from "../access/records";
import { RULES, type Audience, type RuleName } from "../access/rules";
import { assertRecruiters } from "../access/people";
import { mayUse } from "../access/permissions";
import { viewerInclude, viewerOf, type Viewer } from "../access/viewer";
import { actAs } from "../automations/actor";
import { User } from "../models";
import { verifyToken } from "../utils/jwt";
import { createError } from "./errorHandler";
import { dropPayFields, maySeePay } from "../access/payFields";

export interface AuthenticatedRequest extends Request {
  user?: Viewer & { email: string };
}

// Export alias for AuthRequest
export type AuthRequest = AuthenticatedRequest;

/**
 * The person behind a sign-in, or null when it no longer counts: it expired,
 * the account is not active, or the password was changed since.
 */
export const findSignedIn = async (token: string, isRefreshToken = false): Promise<User | null> => {
  const claims = verifyToken(token, isRefreshToken);
  if (!claims) return null;
  const user = await User.findByPk(claims.userId, {
    attributes: ["id", "email", "role", "status", "session_version"],
    include: [viewerInclude()],
  });
  const isCurrent = user?.status === "active" && user.session_version === (claims.session ?? 0);
  return isCurrent ? user : null;
};

/** Fields that put a person on a record. Whatever the route, that person has to be a recruiter. */
const PEOPLE_FIELDS = ["assigned_to", "primary_recruiter_id", "account_manager_id", "interviewer_id", "assignee_id"];

/** The id of the record a request is about: "/jobs/:jobId", "/jobs/:id", or `submission_id` sent along. */
const namedRecord = ({ params, body }: Request, { param }: RecordRule): string =>
  params[`${param}Id`] ?? params.id ?? String(body?.[`${param}_id`] ?? "");

/**
 * The one place that decides whether a request goes through: who is asking,
 * whether the rule names them, whether the record is theirs, and whether the
 * people they put on it may be there. Used by accessRouter.
 */
export const requireAccess = (rule: RuleName) => {
  const audience: Audience = RULES[rule];

  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> => {
    if (audience === "visitor") return next();
    try {
      const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
      const user = token ? await findSignedIn(token) : null;
      if (user) req.user = { ...(await viewerOf(user)), email: user.email };

      // An expired sign-in still gets the visitor's view.
      if (audience === "anyone") return next();
      if (!token) throw createError("Access token required", 401);
      if (!user || !req.user) throw createError("Invalid or expired token", 401);
      if (!mayUse(req.user, rule)) throw createError("Your role doesn't allow this", 403);
      if ("assertAllowed" in audience) await audience.assertAllowed(req.user, namedRecord(req, audience));
      if (req.method !== "POST" && !maySeePay(req.user)) dropPayFields(req.body);
      if (req.method !== "GET") await assertRecruiters(PEOPLE_FIELDS.map((field) => req.body?.[field]));
      actAs({ userId: user.id }, next);
    } catch (error) {
      next(error);
    }
  };
};
