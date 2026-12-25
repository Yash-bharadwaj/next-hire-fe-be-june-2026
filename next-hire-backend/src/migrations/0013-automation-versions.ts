import { DataTypes } from "sequelize";
import { AutomationPicture, AutomationVersion } from "../models";
import { addColumnIfMissing, type Migration } from ".";

/** Versions of automations and templates, sharing with colleagues, logos, and what a file said last. Only adds. */
export const automationVersions: Migration = {
  id: "0013-automation-versions",
  up: async () => {
    const version = { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 };
    await addColumnIfMissing("automations", "version", version);
    await addColumnIfMissing("automations", "is_shared", {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await addColumnIfMissing("automations", "copied_from", { type: DataTypes.UUID });
    await addColumnIfMissing("automations", "copied_version", { type: DataTypes.INTEGER });
    await addColumnIfMissing("automation_templates", "version", version);
    await addColumnIfMissing("automation_templates", "is_active", {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    });
    await addColumnIfMissing("imported_records", "brought_in", { type: DataTypes.JSON });
    await AutomationVersion.sync();
    await AutomationPicture.sync();
  },
};
