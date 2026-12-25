// Applies pending database changes without starting the server: npm run migrate
import { findMissingColumns, runMigrations } from "../migrations";
import { sequelize } from "../models";
import { logger } from "../utils/logger";

runMigrations()
  .then(findMissingColumns)
  .then((missing) => {
    if (missing.length) throw new Error(`No migration adds: ${missing.join(", ")}`);
    logger.info("Database is up to date");
    return sequelize.close();
  })
  .catch((error) => {
    logger.error("Database update failed", error);
    process.exit(1);
  });
