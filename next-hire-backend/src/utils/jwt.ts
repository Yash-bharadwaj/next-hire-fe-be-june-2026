import jwt, { type SignOptions } from "jsonwebtoken";
import type { DatabaseName } from "../config/database";
import { logger } from "./logger";

export interface JWTPayload {
  userId: string;
  email: string;
  role: "candidate" | "recruiter" | "vendor" | "admin";
  /** The account's session_version when this sign-in was given. */
  session?: number;
  /** Where the account is. Sign-ins from before there were two databases don't say. */
  database?: DatabaseName;
  iat?: number;
  exp?: number;
}

const PLACEHOLDER_SECRET = /^(default|your-super-secret|changeme|secret$)/i;

const requireSecret = (name: "JWT_SECRET" | "JWT_REFRESH_SECRET"): string => {
  const secret = process.env[name];
  if (!secret) throw new Error(`${name} is not set. Add it to the backend's environment settings.`);
  if (process.env.NODE_ENV === "production" && PLACEHOLDER_SECRET.test(secret)) {
    throw new Error(`${name} is still a placeholder. Set a long random value before going live.`);
  }
  return secret;
};

export const getJwtSecret = () => requireSecret("JWT_SECRET");
const getJwtRefreshSecret = () => requireSecret("JWT_REFRESH_SECRET");

/** Called at startup, so a missing secret stops the server instead of weakening logins. */
export const assertJwtConfig = () => {
  getJwtSecret();
  getJwtRefreshSecret();
};

export const generateTokens = (payload: Omit<JWTPayload, "iat" | "exp">) => {
  const accessToken = jwt.sign(payload, getJwtSecret(), {
    expiresIn: (process.env.JWT_EXPIRES_IN || "15m") as SignOptions["expiresIn"],
  });

  const refreshToken = jwt.sign(payload, getJwtRefreshSecret(), {
    expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || "7d") as SignOptions["expiresIn"],
  });

  return { accessToken, refreshToken };
};

export const verifyToken = (token: string, isRefreshToken = false): JWTPayload | null => {
  try {
    const secret = isRefreshToken ? getJwtRefreshSecret() : getJwtSecret();
    const decoded = jwt.verify(token, secret) as JWTPayload;
    return decoded;
  } catch (error) {
    // One that has run out is no problem: the app signs in again by itself.
    if (!(error instanceof jwt.TokenExpiredError)) logger.warn(`Sign-in refused: ${(error as Error).message}`);
    return null;
  }
};
