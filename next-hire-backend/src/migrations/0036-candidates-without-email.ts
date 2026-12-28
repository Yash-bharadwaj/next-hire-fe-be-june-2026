import { QueryTypes } from "sequelize";
import type { Migration } from ".";
import { sequelize } from "../config/database";

/** A resume without an email address becomes a candidate too, so an account can be without one. */
export const candidatesWithoutEmail: Migration = {
  id: "0036-candidates-without-email",
  up: async () => {
    if (sequelize.getDialect() === "postgres") {
      await sequelize.query("ALTER TABLE users ALTER COLUMN email DROP NOT NULL");
      return;
    }
    // SQLite can't change a column. This is its own way to take away such a rule, without
    // writing the table again: https://www.sqlite.org/lang_altertable.html#otheralter
    const [{ schema_version }] = await sequelize.query<{ schema_version: number }>("PRAGMA schema_version", {
      type: QueryTypes.SELECT,
    });
    await sequelize.query("PRAGMA writable_schema = ON");
    await sequelize.query(
      `UPDATE sqlite_master SET sql = REPLACE(sql, '\`email\` VARCHAR(255) NOT NULL', '\`email\` VARCHAR(255)')
       WHERE type = 'table' AND name = 'users'`,
    );
    await sequelize.query(`PRAGMA schema_version = ${schema_version + 1}`);
    await sequelize.query("PRAGMA writable_schema = OFF");
  },
};
