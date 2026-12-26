import type { Tone } from "@/lib/status";

/** What is typed in a form: text, or a list of words. */
export type FormValue = string | string[];
export type FormValues = Record<string, FormValue>;

/** One entry of a simple form. `ValueFields` draws it. */
export interface FormField {
  /** The name of the value on the server. */
  name: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "url"
    | "number"
    | "date"
    | "multiline"
    | "tags"
    | "select"
    /** A select with a search box, for a long list. */
    | "search"
    | "rating"
    | "country"
    | "currency"
    | "state"
    | "city";
  placeholder?: string;
  required?: boolean;
  max?: number;
  /** A count, such as years: no fractions. */
  whole?: boolean;
  options?: { value: string; label: string }[];
  tone?: Tone;
  /** For a day: the name of the one it can't lie before. */
  notBefore?: string;
  /** Shown, but decided by another field. */
  locked?: boolean;
  /** Short help under the field. */
  hint?: string;
  /** Shown for an empty list that can't be changed. */
  empty?: string;
}

/** What the server sent, as text and lists for the form. Without a record, all fields are empty. */
export const toFormValues = (fields: FormField[], record: object = {}): FormValues => {
  const stored = record as Record<string, unknown>;
  return Object.fromEntries(
    fields.map(({ name, type }) => [
      name,
      type === "tags"
        ? ((stored[name] as string[] | null) ?? [])
        : // A day comes with a time.
          String(stored[name] ?? (type === "currency" ? "USD" : "")).slice(0, type === "date" ? 10 : undefined),
    ]),
  );
};

/** The form as the server wants it. Empty fields become null, so clearing one is saved too. */
export const toServerValues = (fields: FormField[], values: FormValues): Record<string, unknown> =>
  Object.fromEntries(
    fields.map(({ name, type }) => {
      const value = values[name];
      if (Array.isArray(value)) return [name, value];
      const text = value.trim();
      const isNumber = type === "number" || type === "rating";
      return [name, text === "" ? null : isNumber ? Number(text) : text];
    }),
  );

/** For something new: leaves out what wasn't filled in. */
export const withoutEmpty = (values: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null));

/** The first required field that is still empty. */
export const findMissing = (fields: FormField[], values: FormValues) =>
  fields.find(({ name, required }) => {
    const value = values[name];
    return required && (Array.isArray(value) ? value : value.trim()).length === 0;
  });
