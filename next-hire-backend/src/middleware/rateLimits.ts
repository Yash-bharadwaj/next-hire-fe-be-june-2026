import { Request } from "express";
import rateLimit, { MemoryStore } from "express-rate-limit";
import jwt from "jsonwebtoken";
import { getJwtSecret } from "../utils/jwt";
import type { AuthRequest } from "./auth";

const windowMs = parseInt(process.env.RATE_LIMIT_WINDOW || "15") * 60 * 1000;
const envInt = (name: string, fallback: number) => parseInt(process.env[name] || "") || fallback;

const signedInUserId = (req: Request): string | null => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  try {
    return (jwt.verify(header.slice(7), getJwtSecret()) as { userId?: string }).userId || null;
  } catch {
    return null;
  }
};

const clientIp = (req: Request) => req.ip || "unknown";
const emailOf = (req: Request) =>
  String(req.body?.email || "")
    .trim()
    .toLowerCase();

// Signed-in people are counted one by one, so an office sharing a single
// internet connection doesn't share a single allowance.
export const apiLimiter = rateLimit({
  windowMs,
  max: (req) =>
    signedInUserId(req as unknown as Request)
      ? envInt("RATE_LIMIT_MAX", 1000)
      : envInt("RATE_LIMIT_ANONYMOUS_MAX", 300),
  keyGenerator: (req) => {
    const request = req as unknown as Request;
    const userId = signedInUserId(request);
    return userId ? `user:${userId}` : `ip:${clientIp(request)}`;
  },
  message: { success: false, message: "Too many requests. Please try again later." },
});

const failedAttempts = (keyOf: (req: Request) => string) =>
  rateLimit({
    windowMs,
    max: envInt("AUTH_RATE_LIMIT_MAX", 10),
    skipSuccessfulRequests: true,
    keyGenerator: (req) => keyOf(req as unknown as Request),
    message: {
      success: false,
      message: "Too many failed attempts. Please wait 15 minutes and try again.",
    },
  });

// Per person and connection, so nobody can lock someone else out by guessing.
export const loginLimiter = failedAttempts((req) => `login:${clientIp(req)}:${emailOf(req)}`);

/** Someone at an unlocked computer shouldn't be able to try out passwords. */
export const passwordLimiter = failedAttempts((req) => `password:${(req as AuthRequest).user?.userId}`);

// A 6-digit code is short enough to guess from many connections at once, so
// codes are limited per account wherever the attempts come from.
export const codeLimiter = failedAttempts((req) => `code:${emailOf(req) || clientIp(req)}`);

// Stops an address from being flooded with codes and reset emails.
export const emailSendLimiter = rateLimit({
  windowMs,
  max: envInt("EMAIL_RATE_LIMIT_MAX", 5),
  keyGenerator: (req) => {
    const request = req as unknown as Request;
    return `send:${emailOf(request) || clientIp(request)}`;
  },
  message: {
    success: false,
    message: "Too many emails requested. Please wait 15 minutes and try again.",
  },
});

const AI_REQUESTS_MAX = envInt("AI_RATE_LIMIT_MAX", 100);
const aiStore = new MemoryStore();
const aiKey = (userId?: string) => `ai:${userId}`;

// The AI allowance is shared by everyone, so one account may only use part of it.
export const aiLimiter = rateLimit({
  windowMs,
  max: AI_REQUESTS_MAX,
  store: aiStore,
  keyGenerator: (req) => aiKey((req as unknown as AuthRequest).user?.userId),
  message: { success: false, message: "That's a lot of AI requests at once. Please wait 15 minutes and try again." },
});

/** A test calls another system for real, so nobody should be able to flood one with it. */
export const testLimiter = rateLimit({
  windowMs,
  max: envInt("TEST_RATE_LIMIT_MAX", 30),
  keyGenerator: (req) => `test:${(req as unknown as AuthRequest).user?.userId}`,
  message: { success: false, message: "That's a lot of tests at once. Please wait 15 minutes and try again." },
});

/** The same allowance for AI work that comes with something else, such as the estimate on a new job. */
export const mayUseAi = async (userId?: string) =>
  (await aiStore.increment(aiKey(userId))).totalHits <= AI_REQUESTS_MAX;
