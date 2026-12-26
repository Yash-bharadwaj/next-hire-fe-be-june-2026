/*
 * An answer already has the shape that was asked for (see ai/shape.ts), with null
 * for what isn't known. The records of the app use undefined for that.
 */

import { countryOf } from "../../utils/country";
import { normalizeUrl } from "../../utils/normalizeUrl";

export type Given = Record<string, unknown>;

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
export const salary = within(0, 99_999_999);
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

/** A currency as its three letters, such as "INR". */
export const currency = (value: unknown): string | undefined =>
  /^[A-Z]{3}$/.exec(text(value)?.toUpperCase() ?? "")?.[0];

/** A country by its name in the forms. Most models give its two letters, as they are asked to. */
export const country = (value: unknown): string | undefined => countryOf(text(value) ?? "") ?? line(value);
