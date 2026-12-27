// Applies pending database changes without starting the server: npm run migrate
import { closeDatabases } from "../config/database";
import { findMissingColumns, prepareDatabases } from "../migrations";
import { logger } from "../utils/logger";

prepareDatabases(async () => {
  const missing = await findMissingColumns();
  if (missing.length) throw new Error(`No migration adds: ${missing.join(", ")}`);
})
  .then(() => {
    logger.info("The databases are up to date");
    return closeDatabases();
  })
  .catch((error) => {
    logger.error("Database update failed", error);
    process.exit(1);
  });
