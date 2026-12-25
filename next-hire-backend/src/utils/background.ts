import { logger } from "./logger";

/**
 * Runs work the person shouldn't wait for, after the response has been sent.
 * It isn't stored anywhere: if the server stops first, the work is lost. Use it
 * only where that is acceptable, never for something the reply reports on.
 */
export const runInBackground = (name: string, work: () => Promise<unknown>) => {
  setImmediate(() => {
    work().catch((error) => logger.error(`Background work failed: ${name}`, error));
  });
};
