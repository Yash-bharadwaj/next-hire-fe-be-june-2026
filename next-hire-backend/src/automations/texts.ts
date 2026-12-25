import { findField, type ModuleKey } from "./catalogue";
import type { AutomationContext } from "./types";

/** "{{candidate.first_name}}" in a text stands for that detail of the record. */
const PLACE = /\{\{\s*([\w.]+)\s*\}\}/g;

/** The fields that a text mentions, such as "candidate.first_name". */
export const fieldsIn = (text: string): string[] => [...text.matchAll(PLACE)].map(([, path]) => path);

/** These dates come with a time of day. All others are a day, which is the same everywhere. */
const WITH_TIME = new Set(["interview.scheduled_at", "submission.submitted_at"]);

const inWords = (path: string, value: unknown, type: string | undefined, timeZone: string): string => {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(", ");
  switch (type) {
    case "date": {
      const isMoment = WITH_TIME.has(path);
      return new Intl.DateTimeFormat("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        ...(isMoment && { hour: "2-digit", minute: "2-digit", timeZoneName: "short" }),
        timeZone: isMoment ? timeZone : "UTC",
      }).format(new Date(String(value)));
    }
    case "choice": {
      const text = String(value).replace(/[_-]/g, " ");
      return text.charAt(0).toUpperCase() + text.slice(1);
    }
    case "yes_no":
      return value ? "Yes" : "No";
    case "number":
      return Number(value).toLocaleString("en-US");
    default:
      return String(value);
  }
};

/** A text with the record's details in place of the fields it mentions. */
export const fillIn = (text: string, module: ModuleKey, context: AutomationContext, timeZone = "UTC"): string =>
  text
    .replace(PLACE, (_whole, path: string) => {
      const [part, name] = path.split(".");
      return inWords(path, context[part]?.[name], findField(module, path)?.type, timeZone);
    })
    .trim();

export const isTimeZone = (value: unknown): value is string => {
  try {
    return typeof value === "string" && value.length <= 64 && !!new Intl.DateTimeFormat("en", { timeZone: value });
  } catch {
    return false;
  }
};

/** The day it is in this time zone, some days from now, stored the way the app stores a day. */
export const dayFromNow = (days: number, timeZone = "UTC"): Date => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day;
};
