import { sequelize } from "../models";
import type { Migration } from ".";

/** A placement works its commission out by itself now. Those with a percentage only got no amount before. */
export const commissionAmounts: Migration = {
  id: "0029-commission-amounts",
  up: async () => {
    await sequelize.query(
      `UPDATE placements SET commission_amount = ROUND(salary * commission_percentage / 100, 2)
       WHERE commission_amount IS NULL AND commission_percentage > 0`,
    );
  },
};
