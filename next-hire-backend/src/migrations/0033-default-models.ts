import { DataTypes } from "sequelize";
import { addColumnIfMissing, type Migration } from ".";

/** The AI models that a company uses for everything without a model of its own. */
export const defaultModels: Migration = {
  id: "0033-default-models",
  up: async () => {
    for (const column of ["default_model", "default_backup"]) {
      await addColumnIfMissing("ai_settings", column, { type: DataTypes.STRING(150), allowNull: true });
    }
  },
};
