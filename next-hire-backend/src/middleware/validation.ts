import { Request, Response, NextFunction } from "express";
import { validationResult } from "express-validator";
import { createError } from "./errorHandler";

export const validate = (req: Request, res: Response, next: NextFunction): void => {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    // An address that can't be anyone's id is a page that doesn't exist, not a mistake in a form.
    const isUnknownAddress = errors.array().every((error) => error.type === "field" && error.location === "params");
    if (isUnknownAddress) throw createError("Not found", 404);

    const errorMessages = errors.array().map((error) => error.msg);
    throw createError(errorMessages.join(", "), 400);
  }

  next();
};
