import {
  type Model,
  type ModelStatic,
  type Sequelize,
  type ValidationError,
  type ValidationErrorItem,
} from "sequelize";
import { createError } from "../utils/appError";

/*
 * What holds for every record, whichever way it is saved: from a form, a file, an
 * event, the AI or another system. A value has to fit its column, and what is
 * wrong is said in words, with the name of the field. Only what changes is
 * looked at, so that an older record with a mistake can still be edited.
 */

interface ColumnType {
  key: string;
  values?: string[];
  options?: { length?: number; precision?: number; scale?: number };
}

/** What is wrong with a value, said after the name of its field. Nothing when it fits. */
type Check = (value: unknown, type: ColumnType) => string | undefined;

const LARGEST_WHOLE_NUMBER = 2 ** 31 - 1;
const isDate = (value: unknown) => {
  const year = new Date(value as string).getUTCFullYear();
  return year >= 1000 && year <= 9999;
};
const checkDate: Check = (value) => (isDate(value) ? undefined : "isn't a date");

const CHECKS: Record<string, Check> = {
  STRING: (value, { options }) => {
    const longest = options?.length ?? 255;
    return String(value).length > longest ? `can have up to ${longest} characters` : undefined;
  },
  INTEGER: (value) => {
    if (!Number.isInteger(Number(value))) return "has to be a whole number";
    return Math.abs(Number(value)) > LARGEST_WHOLE_NUMBER ? "is too large" : undefined;
  },
  DECIMAL: (value, { options }) => {
    if (!Number.isFinite(Number(value))) return "has to be a number";
    const digits = (options?.precision ?? 10) - (options?.scale ?? 0);
    return Math.abs(Number(value)) >= 10 ** digits ? "is too large" : undefined;
  },
  ENUM: (value, { values }) => (values?.includes(String(value)) ? undefined : `can't be "${String(value)}"`),
  DATE: checkDate,
  DATEONLY: checkDate,
};

/** "application_deadline" is "Application deadline", and "client_contact_id" is "Client contact". */
export const labelOf = (name: string): string => {
  const words = name.replace(/_id$/, "").replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const refuse = (what: string): never => {
  throw createError(what, 400);
};

const checkFields = (record: Model) => {
  const columns = (record.constructor as ModelStatic<Model>).getAttributes();
  for (const name of record.changed() || []) {
    const column = columns[name];
    if (!column) continue;
    const type = column.type as unknown as ColumnType;
    let value: unknown = record.getDataValue(name as never);
    if (type.key === "STRING" && typeof value === "string" && value !== value.trim()) {
      value = value.trim();
      record.setDataValue(name as never, value as never);
    }
    const isText = type.key === "STRING" || type.key === "TEXT";
    // A number, a day or a choice that was emptied in a form.
    if (!isText && value === "") {
      value = null;
      record.setDataValue(name as never, value as never);
    }
    if (value === null && column.allowNull === false) refuse(`${labelOf(name)} is required`);
    // One that starts empty may stay so.
    const isNeeded = column.allowNull === false && column.defaultValue === undefined;
    if (isText && isNeeded && typeof value === "string" && !value.trim()) {
      refuse(`${labelOf(name)} is required`);
    }
    // An object is a piece of SQL, such as a counter that goes up.
    if (
      value === null ||
      value === undefined ||
      value === "" ||
      (typeof value === "object" && !(value instanceof Date))
    )
      continue;
    const wrong = CHECKS[type.key]?.(value, type);
    if (wrong) refuse(`${labelOf(name)} ${wrong}`);
  }
};

type Hooked = Pick<ModelStatic<Model>, "addHook"> | Sequelize;

/** Looks at a record before it is saved, alone or with many others. */
const beforeSaving = (target: Hooked, check: (record: Model) => void) => {
  const hooked = target as ModelStatic<Model>;
  hooked.addHook("beforeValidate", (record: Model) => check(record));
  hooked.addHook("beforeBulkCreate", (records: Model[]) => records.forEach(check));
};

/** Every value of every record has to fit its column. */
export const keepFieldsFitting = (sequelize: Sequelize) => beforeSaving(sequelize, checkFields);

const asNumber = (value: unknown): number => {
  if (value === null || value === undefined || value === "") return NaN;
  return typeof value === "object" || Number.isNaN(Number(value)) ? new Date(value as Date).getTime() : Number(value);
};

/** A rule of one kind of record, which gives back what is wrong with it. */
export const keepTrue = <Record extends Model>(
  model: ModelStatic<Record>,
  whatIsWrong: (record: Record) => string | undefined,
) =>
  beforeSaving(model as unknown as ModelStatic<Model>, (record) => {
    const wrong = whatIsWrong(record as Record);
    if (wrong) refuse(wrong);
  });

/** One field is never above another: a lowest salary, or a start. `message` says so when it is. */
export const keepInOrder = <Record extends Model>(
  model: ModelStatic<Record>,
  pairs: [from: keyof Record & string, to: keyof Record & string, message: string][],
) =>
  keepTrue(model, (record) => {
    const isWrong = ([from, to]: (typeof pairs)[number]) =>
      (record.changed(from as never) || record.changed(to as never)) &&
      asNumber(record.get(from)) > asNumber(record.get(to));
    return pairs.find(isWrong)?.[2];
  });

/** What a rule inside a model means, such as `validate: { min: 0 }`. */
const describeInvalid = ({ path, type, validatorKey, validatorArgs }: ValidationErrorItem): string => {
  const label = labelOf(path ?? "This");
  if (type?.startsWith("notNull")) return `${label} is required`;
  const [least, most] = (validatorArgs ?? []).flat() as unknown[];
  switch (validatorKey) {
    case "min":
      return `${label} has to be at least ${String(least)}`;
    case "max":
      return `${label} can be at most ${String(least)}`;
    case "len":
      return `${label} needs ${String(least)} to ${String(most)} characters`;
    case "isEmail":
      return `${label} isn't an email address`;
    case "isPhoneNumber":
      return `${label} isn't a phone number`;
    case "isKnownCurrency":
      return `${label} isn't a currency, such as INR`;
    case "is": // a pattern, which only times of day have
      return `${label} isn't a time, such as 09:30`;
    case "isUrl":
      return `${label} isn't a web address`;
    default:
      return `${label} isn't valid`;
  }
};

/** Why the database's own rules refused a record, in words. */
export const reasonOf = ({ errors: [first] }: ValidationError): string =>
  first ? describeInvalid(first) : "Something in it isn't valid";
