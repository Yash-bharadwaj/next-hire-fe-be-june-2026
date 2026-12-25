import { DataTypes } from "sequelize";
import { FirstMessage } from "../models";
import { addColumnIfMissing, type Migration } from ".";

const TABLE = "incoming_addresses";

/** Data that the app fetches from other systems by itself, and addresses that wait for a first message. Only adds. */
export const fetchedData: Migration = {
  id: "0017-fetched-data",
  up: async () => {
    await addColumnIfMissing(TABLE, "fetch", { type: DataTypes.JSON });
    await addColumnIfMissing(TABLE, "next_fetch_at", { type: DataTypes.DATE });
    await addColumnIfMissing(TABLE, "last_fetch", { type: DataTypes.JSON });
    await FirstMessage.sync();
  },
};
