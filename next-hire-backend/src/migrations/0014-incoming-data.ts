import { DataTypes } from "sequelize";
import { IncomingAddress, IncomingMessage } from "../models";
import { addColumnIfMissing, type Migration } from ".";

/** Addresses where other systems send data to, and connections that pause themselves. Only adds. */
export const incomingData: Migration = {
  id: "0014-incoming-data",
  up: async () => {
    await addColumnIfMissing("automation_connections", "failures", {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
    await addColumnIfMissing("automation_connections", "failing_since", { type: DataTypes.DATE });
    await addColumnIfMissing("automation_connections", "paused_at", { type: DataTypes.DATE });
    await addColumnIfMissing("automation_connections", "paused_by", { type: DataTypes.JSON });
    await IncomingAddress.sync();
    await IncomingMessage.sync();
  },
};
