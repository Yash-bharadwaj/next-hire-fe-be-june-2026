import { CalendarAccount, CalendarEntry } from "../models";
import type { Migration } from ".";

/** The Google Calendars of recruiters, and which interviews are in them. */
export const calendarAccounts: Migration = {
  id: "0021-calendar-accounts",
  // Creates the tables with their indexes, and does nothing when they exist.
  up: async () => {
    await CalendarAccount.sync();
    await CalendarEntry.sync();
  },
};
