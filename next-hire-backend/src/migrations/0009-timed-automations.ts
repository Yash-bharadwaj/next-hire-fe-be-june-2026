import { DataTypes } from "sequelize";
import { AutomationTimer, Notification, sequelize } from "../models";
import { addColumnIfMissing, type Migration } from ".";

/** Automations that wait for a time and act inside the app. Only adds, so the version before still runs. */
export const timedAutomations: Migration = {
  id: "0009-timed-automations",
  up: async () => {
    await addColumnIfMissing("automation_events", "chain", { type: DataTypes.JSON });
    await addColumnIfMissing("automations", "timing", { type: DataTypes.JSON });
    await addColumnIfMissing("automations", "time_zone", { type: DataTypes.STRING(64) });
    await addColumnIfMissing("automation_steps", "kind", {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: "webhook",
    });
    await AutomationTimer.sync();
    await Notification.sync();

    for (const table of ["jobs", "submissions", "tickets"]) {
      await addColumnIfMissing(table, "status_changed_at", { type: DataTypes.DATE });
      // The last change of any kind is the latest that the status can have changed.
      await sequelize.query(`UPDATE ${table} SET status_changed_at = updated_at WHERE status_changed_at IS NULL`);
    }
  },
};
