import { DataTypes } from "sequelize";
import { sequelize, TeamRole } from "../models";
import { addColumnIfMissing, type Migration } from ".";

/** Jobs that only the people on them know of, and the right to see rates, which every role with placements had. */
export const confidentialJobs: Migration = {
  id: "0025-confidential-jobs",
  up: async () => {
    await addColumnIfMissing("jobs", "is_confidential", {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    // Looked up on every request, and there are only a few.
    await sequelize.query("CREATE INDEX IF NOT EXISTS jobs_confidential ON jobs (id) WHERE is_confidential");
    await sequelize.query("CREATE INDEX IF NOT EXISTS job_team_members_user_id ON job_team_members (user_id)");
    for (const role of await TeamRole.findAll()) {
      const sawPay = ["jobs.view", "placements.view"].some((key) => role.permissions.includes(key));
      if (!sawPay || role.permissions.includes("pay.view")) continue;
      await role.update({ permissions: [...role.permissions, "pay.view"] });
    }
  },
};
