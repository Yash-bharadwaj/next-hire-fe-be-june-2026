import { DataTypes } from "sequelize";
import { addColumnIfMissing, type Migration } from ".";

/** Counts password changes. A sign-in from before the last one no longer works. */
export const sessionVersion: Migration = {
  id: "0007-session-version",
  up: () =>
    addColumnIfMissing("users", "session_version", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }),
};
