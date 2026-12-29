/*
 * An answer already has the shape that was asked for (see ai/shape.ts), with null
 * for what isn't known. The records of the app use undefined for that.
 */

import type { Material } from "../types";
import { countryOf } from "../../utils/country";
import { isCurrency } from "../../utils/currency";
import { normalizeUrl } from "../../utils/normalizeUrl";
import { isPhoneNumber } from "../../validators/phoneValidator";

export type Given = Record<string, unknown>;

/** What a model gets to read: the text up to a length, or the file itself. */
export const materialUpTo = (longest: number, { text, file }: Material): Material =>
  file ? { text: "Read the file.", file } : { text: text.slice(0, longest) };

export const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
export const number = (value: unknown): number | undefined => (typeof value === "number" ? value : undefined);
/** What a field of one line can hold, in every table. */
const LONGEST_LINE = 200;
/** A name, a title or a place. A longer one is cut, so that the rest of the answer isn't lost with it. */
export const line = (value: unknown): string | undefined => {
  const given = text(value);
  return given && given.length > LONGEST_LINE ? `${given.slice(0, LONGEST_LINE - 1).trimEnd()}…` : given;
};
export const lines = (value: unknown): string[] => texts(value).flatMap((one) => line(one) ?? []);
/** An address on the web, which is of no use when it is cut. */
export const link = (value: unknown): string | undefined => {
  const address = normalizeUrl(text(value));
  return address && address.length <= 255 ? address : undefined;
};

/** A number that the database can keep: one that can't be meant is left out, like one that isn't known. */
const within = (least: number, most: number) => (value: unknown) => {
  const given = number(value);
  return given !== undefined && given >= least && given <= most ? given : undefined;
};

/** How often each is paid in a year of full-time work. */
const A_YEAR = { hour: 2080, day: 260, week: 52, month: 12, year: 1 };
export const PAY_PERIODS = Object.keys(A_YEAR) as (keyof typeof A_YEAR)[];
const storableSalary = within(0, 99_999_999);
/** What someone is paid in a year, as the app keeps it: 15000 a month is 180000. A model would do this sum wrong at times. */
export const yearly = (amount: unknown, period: unknown): number | undefined =>
  storableSalary((number(amount) ?? NaN) * A_YEAR[oneOf(PAY_PERIODS, period) ?? "year"]);
const experience = within(0, 60);
/** Whole years, as the forms have them: "18 months" is at least 1, and at most 2. */
export const yearsFrom = (value: unknown) => {
  const years = experience(value);
  return years === undefined ? undefined : Math.floor(years);
};
export const yearsTo = (value: unknown) => {
  const years = experience(value);
  return years === undefined ? undefined : Math.ceil(years);
};
const openings = within(1, 10_000);
export const count = (value: unknown) => {
  const given = openings(value);
  return given === undefined ? undefined : Math.round(given);
};
export const yes = (value: unknown): boolean | undefined => (typeof value === "boolean" ? value : undefined);
export const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : [];
export const objects = (value: unknown): Given[] => (Array.isArray(value) ? (value as Given[]) : []);
export const oneOf = <Option extends string>(options: readonly Option[], value: unknown): Option | undefined =>
  options.find((option) => option === value);

/** The lower one first, as some texts name them the other way round. */
export const range = (one: number | undefined, other: number | undefined): [number | undefined, number | undefined] =>
  one !== undefined && other !== undefined && one > other ? [other, one] : [one, other];

/** A currency as its three letters, such as "INR". */
export const currency = (value: unknown): string | undefined => {
  const letters = text(value)?.toUpperCase();
  return isCurrency(letters) ? letters : undefined;
};

/** A phone number as it is written, or nothing when it can't be one. */
export const phone = (value: unknown): string | undefined => {
  const written = line(value);
  return isPhoneNumber(written) ? written : undefined;
};

/** A country by its name in the forms. Most models give its two letters, as they are asked to. */
export const country = (value: unknown): string | undefined => countryOf(text(value) ?? "") ?? line(value);
