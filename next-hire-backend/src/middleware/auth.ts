import { AsyncLocalStorage } from "node:async_hooks";
import { Request, RequestHandler, Response, NextFunction } from "express";
import { databaseFor } from "../access/databases";
import type { RecordRule } from "../access/records";
import { RULES, type Audience, type RuleName } from "../access/rules";
import { mayUse } from "../access/permissions";
import { viewerInclude, viewerOf, type Viewer } from "../access/viewer";
import { actAs } from "../automations/actor";
import { inDatabase } from "../config/database";
import { User } from "../models";
import { verifyToken, type JWTPayload } from "../utils/jwt";
import { createError } from "./errorHandler";
import { dropPayFields, maySeePay } from "../access/payFields";

export interface AuthenticatedRequest extends Request {
  user?: Viewer & { email: string };
  /** Runs something in the name of whoever sent the request, and on their database. */
  inTheirName?: ReturnType<typeof AsyncLocalStorage.snapshot>;
}

// Export alias for AuthRequest
export type AuthRequest = AuthenticatedRequest;

/**
 * The person behind a sign-in, or null when it no longer counts: it expired,
 * the account is not active, or the password was changed since.
 */
export const findSignedIn = async (claims: JWTPayload | null): Promise<User | null> => {
  if (!claims) return null;
  const user = await User.findByPk(claims.userId, {
    attributes: ["id", "email", "role", "status", "session_version"],
    include: [viewerInclude()],
  });
  const isCurrent = user?.status === "active" && user.session_version === (claims.session ?? 0);
  return isCurrent ? user : null;
};

/** The id of the record a request is about: "/jobs/:jobId", "/jobs/:id", or `submission_id` sent along. */
const namedRecord = ({ params, body }: Request, { param }: RecordRule): string =>
  params[`${param}Id`] ?? params.id ?? String(body?.[`${param}_id`] ?? "");

/** Checks who is asking, whether the rule names them, and whether the record is theirs. */
const admit = async (req: AuthenticatedRequest, rule: RuleName, claims: JWTPayload | null) => {
  const audience: Audience = RULES[rule];
  const user = await findSignedIn(claims);
  if (user) req.user = { ...(await viewerOf(user)), email: user.email };

  // An expired sign-in still gets the visitor's view.
  if (audience === "anyone") return;
  if (!req.headers.authorization) throw createError("Access token required", 401);
  if (!req.user) throw createError("Invalid or expired token", 401);
  if (!mayUse(req.user, rule)) throw createError("Your role doesn't allow this", 403);
  if (typeof audience === "object" && "assertAllowed" in audience)
    await audience.assertAllowed(req.user, namedRecord(req, audience));
  if (req.method !== "POST" && !maySeePay(req.user)) dropPayFields(req.body);
};

/**
 * The one place that decides whether a request goes through, and on which
 * database. Used by accessRouter.
 */
export const requireAccess = (rule: RuleName) => {
  const isForVisitors = RULES[rule] === "visitor";

  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = isForVisitors ? undefined : req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
      const claims = token ? verifyToken(token) : null;
      await inDatabase(await databaseFor(rule, req, claims), async () => {
        if (!isForVisitors) await admit(req, rule, claims);
        const goOn = () => {
          req.inTheirName = AsyncLocalStorage.snapshot();
          next();
        };
        if (req.user && RULES[rule] !== "anyone") actAs({ userId: req.user.userId }, goOn);
        else goOn();
      });
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Some handlers, such as the one that takes in files, go on from an event of
 * the connection, which doesn't know whose request it is. So each handler is
 * told again.
 */
export const inTheirName =
  (handler: RequestHandler): RequestHandler =>
  (req: AuthenticatedRequest, res, next) =>
    req.inTheirName!(handler, req, res, next);
