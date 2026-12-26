import { fillPlaces, onlyPlaceIn } from "../texts";
import type { MappedField, TheirValue } from "../types";
import { applyRules, numbersIn, sameWord } from "./changes";
import type { TargetField } from "./targets";
import { valueAt, type FlatRecord } from "./theirs";

/** Other ways to write our choices, so that nobody has to translate what everyone understands. */
const ALSO: Record<string, string[]> = {
  full_time: ["ft", "fulltime", "permanent", "regular", "full time employee", "fte"],
  part_time: ["pt", "parttime"],
  contract: ["contractor", "freelance", "contract to hire", "c2h", "c2c"],
  temporary: ["temp", "seasonal", "interim"],
  active: ["open", "published", "live"],
  paused: ["on hold", "hold"],
  closed: ["filled", "cancelled", "canceled", "archived"],
  high: ["urgent", "critical"],
  medium: ["normal", "standard"],
  day_shift: ["day", "days"],
  night_shift: ["night", "nights"],
  rotating_shift: ["rotating", "rotational"],
  available: ["open to work", "looking"],
  not_available: ["unavailable", "not looking"],
  year: ["yearly", "annual", "annually", "annum", "per year", "per annum", "pa", "p.a."],
  month: ["monthly", "per month", "pm"],
  week: ["weekly", "per week"],
  day: ["daily", "per day"],
  hour: ["hourly", "per hour", "hr"],
};

const YES = ["true", "yes", "y", "1", "remote", "fully remote"];
const NO = ["false", "no", "n", "0", "onsite", "on site", "office", "in office"];

export const inOurWords = (choice: string) => {
  const text = choice.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

type Converted = { value: unknown } | { problem: string };

const asText = (value: NonNullable<TheirValue>) => (Array.isArray(value) ? value.join(", ") : String(value)).trim();

/** "+05:30", "GMT+0530" or "IST" after a time. */
const ZONE = /(?<=\d:\d\d.*)\s*(\b[A-Z]{2,4}|Z)?([+-]\d{2}:?\d{2})?(\s*\(.*\))?$/;

const convertDate = (text: string): Converted => {
  // Seconds or milliseconds since 1970, which is how many systems keep a moment.
  const moment = /^\d{10}$/.test(text) ? Number(text) * 1000 : /^\d{13}$/.test(text) ? Number(text) : undefined;
  if (moment !== undefined) return { value: new Date(moment).toISOString() };
  const [, first, second] = /^(\d{1,2})[/. -](\d{1,2})[/. -]\d{2,4}\b/.exec(text)?.map(Number) ?? [];
  if (first) {
    // There is no 13th month, so "31/01/2027" can only mean one day.
    const change = first > 12 && second <= 12 ? "day_first" : second > 12 && first <= 12 ? "month_first" : undefined;
    const clear = change && String(applyRules(text, { change }));
    if (clear && clear !== text) return convertDate(clear);
    return { problem: `"${text}" can be read in two ways. Say under "Change it" if the day or the month comes first` };
  }
  const [day] = /^\d{4}-\d{2}-\d{2}(?=$|[T ])/.exec(text) ?? [];
  // All our dates are days, and the day that was written counts, whatever the time or time zone after it.
  const read = new Date(day ? `${day}T00:00:00Z` : text.replace(ZONE, ""));
  const isReal = !Number.isNaN(read.getTime());
  if (isReal && !day)
    return { value: new Date(Date.UTC(read.getFullYear(), read.getMonth(), read.getDate())).toISOString() };
  // The 31st of June would quietly become the 1st of July.
  return isReal && read.toISOString().startsWith(day!)
    ? { value: read.toISOString() }
    : { problem: `"${text}" isn't a date we can read` };
};

/** A value of theirs as our field holds it, or why that doesn't work. */
export const convert = ({ type, options, longest }: TargetField, given: NonNullable<TheirValue>): Converted => {
  const text = asText(given);
  switch (type) {
    case "number": {
      const numbers = typeof given === "number" ? [given] : numbersIn(text);
      if (numbers.length === 1) return { value: text.startsWith("-") ? -Math.abs(numbers[0]) : numbers[0] };
      return numbers.length
        ? { problem: `"${text}" has several numbers. Choose the first or the last under "Change it"` }
        : { problem: `"${text}" isn't a number` };
    }
    case "yes_no": {
      const word = sameWord(text);
      if (YES.includes(word)) return { value: true };
      return NO.includes(word) ? { value: false } : { problem: `"${text}" is neither yes nor no` };
    }
    case "choice": {
      const word = sameWord(text);
      const found = options?.find((option) => [option, ...(ALSO[option] ?? [])].some((one) => sameWord(one) === word));
      return found
        ? { value: found }
        : {
            problem: `"${text}" isn't one of the target's choices: ${options?.map(inOurWords).join(", ")}. Translate it in the settings`,
          };
    }
    case "date":
      return convertDate(text);
    case "list": {
      const entries = Array.isArray(given) ? given.map(String) : text.split(/[,;\n|]/);
      return { value: [...new Set(entries.map((entry) => entry.trim()).filter(Boolean))].slice(0, 100) };
    }
    default:
      return longest && text.length > longest
        ? { problem: `This has ${text.length} characters. Up to ${longest} fit` }
        : { value: text };
  }
};

/** What systems and people write where there is nothing to write. */
const EMPTY_SIGNS = /^(n\/a|[-.?]+)$/i;
const EMPTY_WORDS = /^(na|none|nil|null|unknown|tbd|not (available|applicable|provided|specified|given))$/i;
/** Here such a word can be meant: there are people called Null and Na. */
const NAMES = ["first_name", "last_name", "company_name", "title", "city"];

const isNothing = (value: TheirValue, name: string): boolean => {
  if (typeof value !== "string") return false;
  const text = value.trim();
  return EMPTY_SIGNS.test(text) || (!NAMES.includes(name) && EMPTY_WORDS.test(text));
};

/** What their record has for one field, after its rules. */
export const theirValueFor = (field: MappedField, record: FlatRecord): TheirValue => {
  const read = (path: string): TheirValue => {
    const value = valueAt(record, path);
    return isNothing(value, field.name) ? null : value;
  };
  const only = onlyPlaceIn(field.text);
  if (only) return applyRules(read(only), field);
  const words = fillPlaces(field.text, (path) => {
    const value = read(path);
    return value === null ? "" : asText(value);
  });
  // "{{city}}, {{country}}" without a city is the country, and with neither it is nothing.
  const tidy = words.replace(/^[\s,;:/|-]+|[\s,;:/|-]+$/g, "").replace(/([,;])(\s*[,;])+/g, "$1");
  return applyRules(field.text.includes("{{") ? tidy : words, field);
};
