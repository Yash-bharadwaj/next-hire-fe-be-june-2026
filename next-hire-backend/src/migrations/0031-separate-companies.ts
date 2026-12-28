import { DataTypes } from "sequelize";
import { sequelize } from "../models";
import { settleCompanies } from "../services/companyRecords";
import { addColumnIfMissing, type Migration } from ".";

const OWNED = ["jobs", "business_partners", "candidates", "team_roles", "departments"];

/** Every company has its own records, roles and departments, see models/ownership.ts. */
export const separateCompanies: Migration = {
  id: "0031-separate-companies",
  up: async () => {
    for (const table of OWNED) {
      await addColumnIfMissing(table, "company_id", {
        type: DataTypes.UUID,
        allowNull: true,
        references: { model: "companies", key: "id" },
      });
      await sequelize.query(`CREATE INDEX IF NOT EXISTS ${table}_company_id ON ${table} (company_id)`);
    }
    // Two of the same name can exist now, but not in the same company.
    const inAnyCase = sequelize.getDialect() === "postgres" ? "LOWER(name)" : "name COLLATE NOCASE";
    for (const table of ["team_roles", "departments"]) {
      await sequelize.query(`DROP INDEX IF EXISTS ${table}_name`);
      await sequelize.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS ${table}_company_name ON ${table} (company_id, ${inAnyCase})`,
      );
    }
    await settleCompanies();
  },
};
