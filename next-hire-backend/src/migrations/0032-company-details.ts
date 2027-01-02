import { DataTypes } from "sequelize";
import { settleCompanies } from "../services/companyRecords";
import { addColumnIfMissing, type Migration } from ".";

/**
 * What a company says about itself when it signs up. Until its address is confirmed, that waits with its founder.
 * Then everything that was there before gets the company that it belongs to.
 */
export const companyDetails: Migration = {
  id: "0032-company-details",
  up: async () => {
    const lengths = {
      industry: 60,
      size: 20,
      website: 255,
      phone: 40,
      country: 100,
      state: 100,
      city: 100,
      address: 255,
      postal_code: 20,
      tax_id: 40,
    };
    for (const [name, length] of Object.entries(lengths)) {
      await addColumnIfMissing("companies", name, { type: DataTypes.STRING(length), allowNull: true });
    }
    await addColumnIfMissing("recruiters", "company_details", { type: DataTypes.JSON, allowNull: true });
    // Of 0040, and here already because what follows reads every column of a company.
    await addColumnIfMissing("companies", "placement_types", { type: DataTypes.TEXT, allowNull: true });
    // Not a moment earlier: this reads companies and recruiters with all their columns.
    await settleCompanies();
  },
};
