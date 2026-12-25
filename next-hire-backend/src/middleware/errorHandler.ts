import { Request, Response, NextFunction } from "express";
import { loggedUrl } from "../utils/loggedUrl";
import { logger } from "../utils/logger";

export interface AppError extends Error {
  statusCode?: number;
  isOperational?: boolean;
  /** What the database itself said. */
  original?: { code?: string };
}

export const errorHandler = (err: AppError, req: Request, res: Response, _next: NextFunction): void => {
  let { statusCode = 500, message } = err;

  // Sequelize validation errors
  if (err.name === "SequelizeValidationError") {
    statusCode = 400;
    message = "Validation error";
  }

  // Sequelize unique constraint errors
  if (err.name === "SequelizeUniqueConstraintError") {
    statusCode = 409;
    message = "Resource already exists";
  }

  // An ID or number in the address that isn't one. SQLite takes them all, Postgres refuses them.
  if (err.name === "SequelizeDatabaseError" && err.original?.code === "22P02") {
    statusCode = 400;
    message = "The link isn't valid. Open the page from the menu.";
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

export const createError = (message: string, statusCode: number = 500): AppError => {
  const error = new Error(message) as AppError;
  error.statusCode = statusCode;
  error.isOperational = true;
  return error;
};

/** Passes anything a handler throws to `errorHandler`, so every error answer looks the same. */
export const asyncHandler = <Req extends Request = Request>(
  fn: (req: Req, res: Response, next: NextFunction) => unknown,
) => {
  return (req: Req, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};
