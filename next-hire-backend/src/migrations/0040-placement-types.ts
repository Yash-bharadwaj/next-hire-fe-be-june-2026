import { DataTypes } from "sequelize";
import { addColumnIfMissing, type Migration } from ".";

/**
 * Each company has its kinds of employment, such as "Full Time - India", with
 * what the pay is made of and which documents are needed to start. A placement
 * keeps its own copy of both. Only adds.
 */
export const placementTypes: Migration = {
  id: "0040-placement-types",
  up: async () => {
    await addColumnIfMissing("companies", "placement_types", { type: DataTypes.TEXT, allowNull: true });
    await addColumnIfMissing("placements", "employment_type", { type: DataTypes.STRING, allowNull: true });
    await addColumnIfMissing("placements", "pay_period", { type: DataTypes.STRING, allowNull: true });
    await addColumnIfMissing("placements", "compensation", { type: DataTypes.TEXT, allowNull: true });
    await addColumnIfMissing("placements", "onboarding_documents", { type: DataTypes.TEXT, allowNull: true });
  },
};
