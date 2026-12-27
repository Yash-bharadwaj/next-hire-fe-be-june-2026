import { body } from "express-validator";

/**
 * The email address of an account. Capitals make no difference. Dots and what
 * follows a "+" do, also at Gmail: `me+jobs@gmail.com` is an account of its own,
 * and emails go to exactly the address that was given.
 */
export const accountEmailValidation = (field = "email", message = "Valid email is required") =>
  body(field).isEmail().withMessage(message).toLowerCase();
