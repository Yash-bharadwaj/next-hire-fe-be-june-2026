import { DataTypes, QueryTypes } from "sequelize";
import { integrationOf } from "../automations/integrations";
import { sequelize } from "../models";
import { addColumnIfMissing, type Migration } from ".";

/** Which integration a connection belongs to, and how its last test went. Only adds. */
export const integrations: Migration = {
  id: "0015-integrations",
  up: async () => {
    await addColumnIfMissing("automation_connections", "integration", {
      type: DataTypes.STRING(40),
      allowNull: false,
      defaultValue: "webhook",
    });
    await addColumnIfMissing("automation_connections", "last_test", { type: DataTypes.JSON });
    const connections = await sequelize.query<{ id: string; url: string }>(
      "SELECT id, url FROM automation_connections",
      {
        type: QueryTypes.SELECT,
      },
    );
    for (const { id, url } of connections) {
      await sequelize.query("UPDATE automation_connections SET integration = :integration WHERE id = :id", {
        replacements: { id, integration: integrationOf(url) },
      });
    }
  },
};
