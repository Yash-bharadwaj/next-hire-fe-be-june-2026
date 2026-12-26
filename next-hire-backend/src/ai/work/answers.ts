/*
 * An answer already has the shape that was asked for (see ai/shape.ts), with null
 * for what isn't known. The records of the app use undefined for that.
 */

export type Given = Record<string, unknown>;

export const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
export const number = (value: unknown): number | undefined => (typeof value === "number" ? value : undefined);
export const yes = (value: unknown): boolean | undefined => (typeof value === "boolean" ? value : undefined);
export const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : [];
export const objects = (value: unknown): Given[] => (Array.isArray(value) ? (value as Given[]) : []);
export const oneOf = <Option extends string>(options: readonly Option[], value: unknown): Option | undefined =>
  options.find((option) => option === value);

/** A currency as its three letters, such as "INR". */
export const currency = (value: unknown): string | undefined =>
  /^[A-Z]{3}$/.exec(text(value)?.toUpperCase() ?? "")?.[0];
