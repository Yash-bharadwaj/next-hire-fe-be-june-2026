import { findField, MODULES, type ModuleKey } from "./catalogue";
import type { AutomationContext, FilledPlace } from "./types";

/** "{{candidate.first_name}}" in a text stands for that detail of the record. */
const PLACE = /\{\{([^{}]+)\}\}/g;
const ONLY_A_PLACE = /^\s*\{\{([^{}]+)\}\}\s*$/;

/** Puts something in each place of a text. */
export const fillPlaces = (text: string, wordsFor: (path: string) => string): string =>
  text.replace(PLACE, (_whole, path: string) => wordsFor(path.trim())).trim();

/** For a text that is nothing but one place: which one. */
export const onlyPlaceIn = (text: string): string | undefined => ONLY_A_PLACE.exec(text)?.[1].trim();

/** The fields that a text mentions, such as "candidate.first_name". */
export const fieldsIn = (text: string): string[] => [...text.matchAll(PLACE)].map(([, path]) => path.trim());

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
      if (typeof value === "boolean") return value ? "Yes" : "No";
      return typeof value === "object" ? JSON.stringify(value) : String(value);
  }
};

/** Many people have one name only, so an empty last name isn't a missing detail: it goes, with the space before it. */
const LAST_NAME = /\s*\{\{\s*candidate\.last_name\s*\}\}/g;

/** The address of the record in the app, which every event brings along. */
export const RECORD_LINK = "record.link";

/** "Candidate: First name" */
export const nameOf = (module: ModuleKey, path: string): string => {
  if (path === RECORD_LINK) return "Link to the record";
  const [part] = path.split(".");
  const field = findField(module, path);
  return field ? `${MODULES[part as ModuleKey].label}: ${field.label}` : path;
};

/** Puts a record's details in texts, and remembers which places it filled and with what. */
export const createFiller = (module: ModuleKey, context: AutomationContext, timeZone = "UTC") => {
  const filled = new Map<string, string>();

  const raw = (path: string): unknown => {
    const [part, name] = path.split(".");
    return context[part]?.[name] ?? null;
  };
  const words = (path: string) => inWords(path, raw(path), findField(module, path)?.type, timeZone);

  const hasOneName = !!context.candidate?.first_name && !context.candidate.last_name;

  return {
    fill: (text: string): string =>
      fillPlaces(hasOneName ? text.replace(LAST_NAME, "") : text, (path) => {
        const value = words(path);
        filled.set(path, value);
        return value;
      }),
    /** For a text that is nothing but one detail: that detail as data, so a number stays a number. */
    valueOf: (text: string): unknown => {
      const path = onlyPlaceIn(text);
      if (!path) return undefined;
      const value = raw(path);
      const isDay = value !== null && findField(module, path)?.type === "date" && !WITH_TIME.has(path);
      return isDay ? new Date(String(value)).toISOString().slice(0, 10) : value;
    },
    places: (): FilledPlace[] =>
      [...filled].map(([path, value]) => ({ name: nameOf(module, path), value: value || null })),
  };
};

export type Filler = ReturnType<typeof createFiller>;

/** The day it is in this time zone, some days from now, stored the way the app stores a day. */
export const dayFromNow = (days: number, timeZone = "UTC"): Date => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day;
};

/** Candidates get no automatic emails between these hours. "off" sends them at any time. */
const nightHours = (): [number, number] | undefined => {
  const [from, to] = (process.env.AUTOMATION_NIGHT ?? "21-8").split("-").map(Number);
  return Number.isInteger(from) && Number.isInteger(to) ? [from, to] : undefined;
};

/** When it is night in this time zone: the moment it ends. */
export const endOfNight = (timeZone = "UTC", now = new Date()): Date | undefined => {
  const night = nightHours();
  if (!night) return undefined;
  const [from, to] = night;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const [hour, minute] = parts.format(now).split(":").map(Number);
  const isNight = from > to ? hour >= from || hour < to : hour >= from && hour < to;
  if (!isNight) return undefined;
  const minutes = (to * 60 - (hour * 60 + minute) + 24 * 60) % (24 * 60);
  return new Date(Math.floor(now.getTime() / 60_000) * 60_000 + minutes * 60_000);
};
