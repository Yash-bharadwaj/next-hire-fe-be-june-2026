import { DataTypes, QueryTypes } from "sequelize";
import { sequelize } from "../models";
import { addColumnIfMissing, type Migration } from ".";

const TABLE = "automation_connections";

/** More ways to sign in than a key in a header, and what can be done in a connected system. Only adds. */
export const ownIntegrations: Migration = {
  id: "0016-own-integrations",
  up: async () => {
    await addColumnIfMissing(TABLE, "sign_in", { type: DataTypes.JSON });
    await addColumnIfMissing(TABLE, "operations", { type: DataTypes.JSON });
    // A new database never had the old column.
    const columns = await sequelize.getQueryInterface().describeTable(TABLE);
    if (!columns.auth_header_name) return;
    const connections = await sequelize.query<{ id: string; auth_header_name: string }>(
      `SELECT id, auth_header_name FROM ${TABLE} WHERE auth_header_name IS NOT NULL AND auth_header_value IS NOT NULL`,
      { type: QueryTypes.SELECT },
    );
    for (const { id, auth_header_name: name } of connections) {
      await sequelize.query(`UPDATE ${TABLE} SET sign_in = :sign_in WHERE id = :id`, {
        replacements: { id, sign_in: JSON.stringify({ type: "header", name }) },
      });
    }
  },
};
