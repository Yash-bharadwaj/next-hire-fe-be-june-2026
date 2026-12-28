/** Something that a person has to know about, with the number that the answer gets. */
export interface AppError extends Error {
  statusCode?: number;
  isOperational?: boolean;
  /** What in a form it is about, so that the form can say it there. */
  field?: string;
  /** What the database itself said. */
  original?: { code?: string };
}

export const createError = (message: string, statusCode: number = 500): AppError => {
  const error = new Error(message) as AppError;
  error.statusCode = statusCode;
  error.isOperational = true;
  return error;
};

/** For one thing that somebody entered. */
export const createFieldError = (field: string, message: string, statusCode = 400): AppError =>
  Object.assign(createError(message, statusCode), { field });
