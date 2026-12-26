import { DataTypes } from "sequelize";
import { addColumnIfMissing, type Migration } from ".";

/** Since when a calendar reads the link, because what was planned before came by email. */
export const calendarLinkSince: Migration = {
  id: "0023-calendar-link-since",
  up: () => addColumnIfMissing("calendar_links", "read_since", { type: DataTypes.DATE, allowNull: true }),
};
