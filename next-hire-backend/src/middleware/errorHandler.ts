import { Request, Response, NextFunction } from "express";
import { ForeignKeyConstraintError, UniqueConstraintError, ValidationError } from "sequelize";
import { toAppError } from "../ai/problems";
import { AiError } from "../ai/types";
import { describeInvalid, labelOf } from "../models/fieldRules";
import { createError, type AppError } from "../utils/appError";
import { loggedUrl } from "../utils/loggedUrl";
import { logger } from "../utils/logger";

export const errorHandler = (given: AppError, req: Request, res: Response, _next: NextFunction): void => {
  const err: AppError = given instanceof AiError ? toAppError(given) : given;
  let { statusCode = 500, message } = err;

  if (err instanceof UniqueConstraintError) {
    statusCode = 409;
    const [field, ...others] = Object.keys(err.fields);
    message = field && others.length === 0 ? `${labelOf(field)} is already in use` : "This already exists";
  } else if (err instanceof ValidationError) {
    statusCode = 400;
    message = err.errors[0] ? describeInvalid(err.errors[0]) : "Something in it isn't valid";
  }

  // What was chosen is gone, or something else still needs what should go.
  if (err instanceof ForeignKeyConstraintError) {
    const isMissing = /insert or update/.test(err.message);
    statusCode = isMissing ? 400 : 409;
    message = isMissing
      ? "Something that was chosen no longer exists. Reload the page and choose again"
      : "Other records still need this one, so it can't be deleted";
  }

  // An ID or number in the address that isn't one. SQLite takes them all, Postgres refuses them.
  const databaseCode = given.name === "SequelizeDatabaseError" && (given as AppError).original?.code;
  if (databaseCode === "22P02") {
    statusCode = 400;
    message = "The link isn't valid. Open the page from the menu.";
  } else if (databaseCode === "22001" || databaseCode === "22003") {
    // The record's own rules say this better (see models/fieldRules.ts). This is for what is worked out from them.
    statusCode = 400;
    message = databaseCode === "22001" ? "One of the texts is too long" : "One of the numbers is too large";
  }

  // JWT errors
  if (err.name === "JsonWebTokenError") {
    statusCode = 401;
    message = "Invalid token";
  }

  if (err.name === "TokenExpiredError") {
    statusCode = 401;
    message = "Token expired";
  }

  // Multer file upload errors (file too large, unexpected field, etc.)
  if (err.name === "MulterError") {
    statusCode = 400;
  }

  // A refused or mistyped request is normal; only our own failures are errors.
  logger.log(statusCode >= 500 ? "error" : "warn", `${statusCode} ${req.method} ${loggedUrl(req)}: ${err.message}`, {
    stack: statusCode >= 500 ? err.stack : undefined,
    ip: req.ip,
    userAgent: req.get("User-Agent"),
  });

  // Don't leak error details in production
  const response: Record<string, unknown> = {
    success: false,
    message: process.env.NODE_ENV === "production" && statusCode === 500 ? "Internal server error" : message,
    timestamp: new Date().toISOString(),
  };

  if (process.env.NODE_ENV === "development") {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
};

export { createError, type AppError };

/** Passes anything a handler throws to `errorHandler`, so every error answer looks the same. */
export const asyncHandler = <Req extends Request = Request>(
  fn: (req: Req, res: Response, next: NextFunction) => unknown,
) => {
  return (req: Req, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};
