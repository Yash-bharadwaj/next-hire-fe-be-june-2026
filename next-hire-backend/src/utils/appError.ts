/** Something that a person has to know about, with the number that the answer gets. */
export interface AppError extends Error {
  statusCode?: number;
  isOperational?: boolean;
  /** What the database itself said. */
  original?: { code?: string };
}

export const createError = (message: string, statusCode: number = 500): AppError => {
  const error = new Error(message) as AppError;
  error.statusCode = statusCode;
  error.isOperational = true;
  return error;
};
