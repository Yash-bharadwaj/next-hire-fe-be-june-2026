import type { Request } from "express";

export const isTimeZone = (value: unknown): value is string => {
  try {
    return typeof value === "string" && value.length <= 64 && !!new Intl.DateTimeFormat("en", { timeZone: value });
  } catch {
    return false;
  }
};

/** Where the person is, if their app said so. */
export const zoneOf = ({ body }: Pick<Request, "body">) => (isTimeZone(body?.time_zone) ? body.time_zone : undefined);
