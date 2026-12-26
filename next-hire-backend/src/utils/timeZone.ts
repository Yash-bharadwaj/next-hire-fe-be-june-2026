import type { Request } from "express";

export const isTimeZone = (value: unknown): value is string => {
  try {
    return typeof value === "string" && value.length <= 64 && !!new Intl.DateTimeFormat("en", { timeZone: value });
  } catch {
    return false;
  }
};

// Making one takes far longer than using it, and reports ask for thousands of days.
const dayFormats = new Map<string, Intl.DateTimeFormat>();
const dayFormat = (timeZone: string) => {
  const known = dayFormats.get(timeZone) ?? new Intl.DateTimeFormat("en-CA", { timeZone });
  dayFormats.set(timeZone, known);
  return known;
};

/** Where the person is, if their app said so. */
export const zoneOf = ({ body, query }: Pick<Request, "body"> & Partial<Pick<Request, "query">>): string | undefined =>
  [body?.time_zone, query?.time_zone].find(isTimeZone);

/** "2026-12-26": the day a moment falls on in a time zone. */
export const dayIn = (date: Date, timeZone: string) => dayFormat(timeZone).format(date);

/** How far the clocks of a time zone are ahead of UTC at a moment, in milliseconds. */
const offsetAt = (moment: number, timeZone: string): number => {
  const clock = new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "medium" });
  return Date.parse(`${clock.format(moment).replace(" ", "T")}Z`) - moment;
};

/** The moment a day such as "2026-12-26" begins in a time zone. */
export const startOfDay = (day: string, timeZone = "UTC"): Date => {
  const inUtc = Date.parse(`${day}T00:00:00Z`);
  // Taken again at the moment found first, for a day on which the clocks change.
  const about = inUtc - offsetAt(inUtc, timeZone);
  return new Date(inUtc - offsetAt(about, timeZone));
};

/** The first days of the last months, the newest first: "2026-12-01", "2026-11-01". */
export const lastMonths = (count: number, timeZone?: string): string[] => {
  const [year, month] = todayIn(timeZone).split("-").map(Number);
  return Array.from({ length: count }, (_, back) =>
    new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 10),
  );
};

/** The day it is where the person is. Without a time zone, the day in UTC. */
export const todayIn = (timeZone = "UTC") => dayIn(new Date(), timeZone);
