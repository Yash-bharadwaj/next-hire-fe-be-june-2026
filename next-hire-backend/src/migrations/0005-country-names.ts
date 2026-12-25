import { sequelize } from "../models";
import { DEFAULT_COUNTRY } from "../utils/country";
import type { Migration } from ".";

/** Jobs used to store "US" by default, while every form lists countries by name. */
export const countryNames: Migration = {
  id: "0005-country-names",
  up: async () => {
    await sequelize.query("UPDATE jobs SET country = :name WHERE country IN ('US', 'USA')", {
      replacements: { name: DEFAULT_COUNTRY },
    });
    if (sequelize.getDialect() !== "postgres") return;
    await sequelize.query(`ALTER TABLE jobs ALTER COLUMN country SET DEFAULT '${DEFAULT_COUNTRY}'`);
  },
};
