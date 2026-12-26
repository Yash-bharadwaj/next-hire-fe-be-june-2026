import { CalendarLink } from "../models";
import type { Migration } from ".";

/** The private addresses at which calendars read the interviews of a recruiter. */
export const calendarLinks: Migration = {
  id: "0022-calendar-links",
  // Creates the table with its indexes, and does nothing when it exists.
  up: async () => {
    await CalendarLink.sync();
  },
};
