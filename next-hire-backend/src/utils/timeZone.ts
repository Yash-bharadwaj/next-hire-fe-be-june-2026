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
export const zoneOf = ({ body }: Pick<Request, "body">) => (isTimeZone(body?.time_zone) ? body.time_zone : undefined);

/** "2026-12-26": the day a moment falls on in a time zone. */
export const dayIn = (date: Date, timeZone: string) => dayFormat(timeZone).format(date);

/** The day it is where the person is. Without a time zone, the day in UTC. */
export const todayIn = (timeZone = "UTC") => dayIn(new Date(), timeZone);
