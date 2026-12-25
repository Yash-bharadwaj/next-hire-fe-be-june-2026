import { sequelize } from "../models";
import {
  ensureCandidateCreatedByColumn,
  ensureCandidateSkillsSchema,
  ensureEmbeddingColumns,
  ensureHumanReadableIds,
  ensureJobAndSubmissionJsonColumns,
  ensureNewSubmissionStatuses,
  ensureNewTaskStatuses,
  ensureSubmissionsSchema,
  ensureUserProfileImageColumn,
} from "../utils/schemaPatcher";
import type { Migration } from ".";

/**
 * Brings a new database, or one from before migrations existed, to the current
 * models. This used to run on every start.
 */
export const baseline: Migration = {
  id: "0001-baseline",
  up: async () => {
    const tables = await sequelize.getQueryInterface().showAllTables();
    if (tables.includes("users")) {
      await ensureCandidateCreatedByColumn();
      await ensureJobAndSubmissionJsonColumns();
      await ensureCandidateSkillsSchema();
      await ensureSubmissionsSchema();
      await ensureUserProfileImageColumn();
      await ensureEmbeddingColumns();
      await ensureNewSubmissionStatuses();
      if (tables.includes("tasks")) await ensureNewTaskStatuses();
    }
    // drop: false keeps columns that aren't on a model, such as embedding_vector.
    await sequelize.sync({ alter: { drop: false } });
    await ensureHumanReadableIds();
  },
};
