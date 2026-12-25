import { createError } from "../../middleware/errorHandler";
import type { Theirs, TheirField, TheirType, TheirValue } from "../types";

/**
 * Reads the data of another system: an example of it, or its JSON Schema.
 * A field is known by where it is: "office.city" is the city inside the
 * office, and "skills[].name" is the name of each of the skills.
 */

const LONGEST_TEXT = 5_000_000;
const MAX_FIELDS = 300;
const MAX_DEPTH = 8;
/** Enough records to meet the fields that only some of them have. */
const LOOKED_AT = 50;
const LONGEST_EXAMPLE = 300;
const LONGEST_PATH = 200;

type Json = unknown;
type JsonObject = Record<string, Json>;

/** One of their records: every field by its path. */
export type FlatRecord = Record<string, TheirValue>;

const refuse = (message: string): never => {
  throw createError(message, 400);
};

const isObject = (value: Json): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isListOfRecords = (value: Json): value is JsonObject[] =>
  Array.isArray(value) && value.length > 0 && value.every(isObject);

/** Not something that every object has, such as "constructor". */
const hasOwn = (holder: object, name: string) => Object.prototype.hasOwnProperty.call(holder, name);

/** Braces are how a text holds a field, so a name can't have them. */
const isUsable = (path: string) => path.length <= LONGEST_PATH && !/[{}]/.test(path);

const join = (path: string, name: string) => (path ? `${path}.${name}` : name);

export const parseJson = (text: unknown): Json => {
  if (typeof text !== "string" || !text.trim()) return refuse("Choose a file, or paste its text");
  if (text.length > LONGEST_TEXT) return refuse("This is too big. Up to 5 MB fits.");
  try {
    // Some systems put an invisible mark before the text.
    return JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    return refuse(`This isn't valid JSON: ${(error as Error).message}`);
  }
};

/**
 * Many systems keep the fields that a customer added as a list of names and
 * values: `[{ "name": "Employment Type", "value": "Contract" }]`. Each name is
 * a field of its own then.
 */
const namedValues = (list: JsonObject[]): [string, Json][] => {
  const labelOf = (item: JsonObject) => [item.name, item.label, item.key].find((name) => typeof name === "string");
  const isNamed = list.every((item) => "value" in item && labelOf(item)) && new Set(list.map(labelOf)).size > 1;
  return isNamed ? list.map((item) => [String(labelOf(item)), item.value]) : [];
};

/** All fields of a record by their path, as far as they hold something that can be used. */
export const flatten = (record: Json): FlatRecord => {
  const flat = new Map<string, TheirValue>();
  const walk = (value: Json, path: string, depth: number) => {
    if (depth > MAX_DEPTH) return;
    if (isObject(value)) {
      Object.entries(value).forEach(([name, inside]) => walk(inside, join(path, name), depth + 1));
    } else if (isListOfRecords(value)) {
      const entries = new Map<string, TheirValue[]>();
      for (const [name, one] of value.flatMap((item) => Object.entries(flatten(item)))) {
        if (one !== null) entries.set(name, [...(entries.get(name) ?? []), ...(Array.isArray(one) ? one : [one])]);
      }
      entries.forEach((all, name) => flat.set(`${path}[].${name}`, all as TheirValue));
      namedValues(value).forEach(([name, one]) => walk(one, `${path}[].${name}`, depth + 1));
    } else if (path) {
      flat.set(
        path,
        Array.isArray(value) ? value.filter((one) => one !== null && typeof one !== "object") : (value as TheirValue),
      );
    }
  };
  walk(record, "", 0);
  return Object.fromEntries([...flat].filter(([path]) => isUsable(path)));
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}.*)?$/;

const typeOf = (value: TheirValue): TheirType => {
  if (Array.isArray(value)) return "list";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "yes_no";
  return typeof value === "string" && ISO_DATE.test(value) ? "date" : "text";
};

const isEmpty = (value: TheirValue | undefined) =>
  value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);

/** Short enough to keep with the mapping. */
const shorten = (value: TheirValue): TheirValue => {
  if (Array.isArray(value)) return value.slice(0, 10).map((one) => shorten(one) as string);
  return typeof value === "string" ? value.slice(0, LONGEST_EXAMPLE) : value;
};

const fieldsOfRecords = (records: FlatRecord[]): TheirField[] => {
  const paths = [...new Set(records.flatMap((record) => Object.keys(record)))];
  // An empty list in one record is the list of records that others have.
  const isJustEmpty = (path: string) => paths.some((other) => other.startsWith(`${path}[].`));
  return paths
    .filter((path) => !isJustEmpty(path))
    .map((path) => {
      const example = records.map((record) => valueAt(record, path)).find((value) => !isEmpty(value)) ?? null;
      return { path, type: typeOf(example), ...(example !== null && { example: shorten(example) }) };
    });
};

export interface RecordList {
  /** Where the records are: "" is the whole file, "[]" a file that is a list, "data.jobs" a list inside it. */
  path: string;
  count: number;
}

/** Every list of records in a file. */
const listsIn = (json: Json): RecordList[] => {
  if (Array.isArray(json)) return isListOfRecords(json) ? [{ path: "[]", count: json.length }] : [];
  const lists: RecordList[] = [];
  const walk = (value: Json, path: string, depth: number) => {
    if (isListOfRecords(value)) lists.push({ path, count: value.length });
    else if (isObject(value) && depth < 4) {
      Object.entries(value).forEach(([name, inside]) => walk(inside, join(path, name), depth + 1));
    }
  };
  walk(json, "", 0);
  return lists;
};

const inside = (json: Json, path: string): Json => {
  if (path === "[]") return json;
  if (!isObject(json)) return undefined;
  if (hasOwn(json, path)) return json[path];
  // A name can have a dot itself, so the longest name that is there counts.
  const names = path.split(".");
  for (let length = names.length - 1; length > 0; length--) {
    const name = names.slice(0, length).join(".");
    if (hasOwn(json, name)) return inside(json[name], names.slice(length).join("."));
  }
  return undefined;
};

const withoutLists = (path: string) => path.replace(/\[\]/g, "");

/**
 * What a record has under a path, or null. The same system can send one place
 * or a list of them, and "Acme" or `{ name: "Acme" }`, so those count as well.
 */
export const valueAt = (record: FlatRecord, path: string): TheirValue => {
  if (hasOwn(record, path)) return record[path];
  const plain = withoutLists(path);
  const other = Object.keys(record).find((known) => withoutLists(known) === plain);
  if (other !== undefined) {
    const value = record[other];
    return Array.isArray(value) ? [...new Set(value)] : value;
  }
  const holder = /^(.+)\.(name|value)$/.exec(plain)?.[1];
  return holder && hasOwn(record, holder) ? record[holder] : null;
};

/** The records of a file, each by the paths of its fields. */
export const recordsOf = (json: Json, list: string): FlatRecord[] => {
  const found = list ? inside(json, list) : json;
  // Someone who mapped a list can also send one record on its own, and the other way round.
  const records = Array.isArray(found) ? found : [found ?? json];
  if (!records.length || !records.every(isObject)) return refuse("There are no records in this file");
  return records.map(flatten);
};

/** Whether it is an answer with nothing in it, as when there is nothing new. */
export const isEmptyList = (json: Json, list: string): boolean => {
  const found = list ? inside(json, list) : json;
  return Array.isArray(found) && found.length === 0;
};

/** Whether the records are in a list, or the whole file is one: a job can have lists of its own, such as skills. */
const usualList = (json: Json, lists: RecordList[]): string => {
  if (Array.isArray(json)) return "[]";
  const [longest] = [...lists].sort((one, other) => other.count - one.count);
  if (!longest) return "";
  const own = Object.keys(flatten(json)).filter((path) => !path.includes("[]")).length;
  const each = Object.keys(recordsOf(json, longest.path)[0]).length;
  return each > own ? longest.path : "";
};

const isSchema = (json: Json): json is JsonObject =>
  isObject(json) &&
  (typeof json.$schema === "string" ||
    (json.type === "object" && isObject(json.properties)) ||
    (json.type === "array" && isObject(json.items) && !("length" in json)));

/** The fields that a JSON Schema describes. */
const readSchema = (root: JsonObject): Theirs => {
  const fields = new Map<string, TheirField>();
  let list = "";

  const resolve = (schema: Json, hops = 0): JsonObject => {
    if (!isObject(schema)) return {};
    if (typeof schema.$ref === "string" && hops < 10) {
      const target = schema.$ref
        .replace(/^#\/?/, "")
        .split("/")
        .filter(Boolean)
        .map((name) => name.replace(/~1/g, "/").replace(/~0/g, "~"))
        .reduce<Json>((at, name) => (isObject(at) ? at[name] : undefined), root);
      const { $ref: _ref, ...rest } = schema;
      return { ...resolve(target, hops + 1), ...rest };
    }
    const isNothing = (one: Json) => isObject(one) && one.type === "null";
    const choices = [schema.anyOf, schema.oneOf].find(Array.isArray) as Json[] | undefined;
    const parts = [...((Array.isArray(schema.allOf) ? schema.allOf : []) as Json[])];
    if (choices) parts.push(choices.find((one) => !isNothing(one)));
    return parts.reduce<JsonObject>((whole, part) => {
      const one = resolve(part, hops + 1);
      return {
        ...whole,
        ...one,
        ...(whole.properties || one.properties
          ? { properties: { ...(whole.properties as JsonObject), ...(one.properties as JsonObject) } }
          : {}),
        required: [...((whole.required as string[]) ?? []), ...((one.required as string[]) ?? [])],
      };
    }, schema);
  };

  const kindOf = ({ type, properties, items, enum: values }: JsonObject) => {
    const named = Array.isArray(type) ? type.find((one) => one !== "null") : type;
    return named ?? (properties ? "object" : items ? "array" : values ? "string" : undefined);
  };

  const exampleOf = (schema: JsonObject): TheirValue | undefined => {
    const given = [(schema.examples as Json[])?.[0], schema.example, schema.default, schema.const];
    const example = given.find((value) => value !== undefined && value !== null && !isObject(value));
    return (example ?? (schema.enum as Json[])?.[0]) as TheirValue | undefined;
  };

  const walk = (given: Json, path: string, isRequired: boolean, depth: number) => {
    if (depth > MAX_DEPTH) return;
    const schema = resolve(given);
    const kind = kindOf(schema);
    if (kind === "object") {
      const required = Array.isArray(schema.required) ? schema.required : [];
      Object.entries((schema.properties as JsonObject) ?? {}).forEach(([name, inner]) =>
        walk(inner, join(path, name), required.includes(name) && (isRequired || !path), depth + 1),
      );
      return;
    }
    const items = kind === "array" ? resolve(schema.items) : undefined;
    if (items && kindOf(items) === "object") return walk(items, `${path}[]`, false, depth + 1);
    if (!path || !isUsable(path)) return;

    const values = schema.enum ?? items?.enum;
    const example = exampleOf(schema);
    const isDate = /^date(-time)?$/.test(String(schema.format));
    const type: TheirType =
      kind === "array" || path.includes("[]")
        ? "list"
        : kind === "number" || kind === "integer"
          ? "number"
          : kind === "boolean"
            ? "yes_no"
            : isDate
              ? "date"
              : "text";
    const asList = (value: TheirValue) => (type === "list" && !Array.isArray(value) ? [value as string] : value);
    fields.set(path, {
      path,
      type,
      ...(example !== undefined && { example: shorten(asList(example)) }),
      ...(isRequired && { required: true }),
      ...(Array.isArray(values) && { options: values.slice(0, 100).map((value) => String(value).slice(0, 200)) }),
    });
  };

  // What describes a list of records is about each of them.
  const whole = resolve(root);
  const properties = Object.entries((whole.properties as JsonObject) ?? {});
  const recordsIn = properties.length === 1 ? resolve(properties[0][1]) : undefined;
  if (kindOf(whole) === "array") {
    list = "[]";
    walk(whole.items, "", true, 0);
  } else if (recordsIn && kindOf(recordsIn) === "array" && kindOf(resolve(recordsIn.items)) === "object") {
    list = properties[0][0];
    walk(recordsIn.items, "", true, 0);
  } else {
    walk(whole, "", true, 0);
  }
  return { fields: [...fields.values()], list };
};

export interface ReadFile {
  kind: "example" | "schema";
  theirs: Theirs;
  /** Where records can be. Empty for a schema. */
  lists: RecordList[];
  /** How many there are, and the first of them to look at. */
  count: number;
  records: FlatRecord[];
}

/** What another system's file holds. `list` is where the person says the records are. */
export const readTheirs = (text: unknown, list?: string): ReadFile => {
  const json = parseJson(text);
  const isDescription = isSchema(json);
  const lists = isDescription ? [] : listsIn(json);
  if (isDescription) {
    const theirs = readSchema(json);
    return { kind: "schema", theirs: assertUsable(theirs), lists, count: 0, records: [] };
  }
  const isKnown = list === "" || lists.some(({ path }) => path === list);
  const chosen = list !== undefined && isKnown ? list : usualList(json, lists);
  const records = recordsOf(json, chosen);
  const looked = records.slice(0, LOOKED_AT);
  return {
    kind: "example",
    theirs: assertUsable({ fields: fieldsOfRecords(looked), list: chosen }),
    lists,
    count: records.length,
    records: looked.slice(0, 20),
  };
};

const assertUsable = (theirs: Theirs): Theirs => {
  if (!theirs.fields.length) return refuse("There are no fields in this file");
  if (theirs.fields.length > MAX_FIELDS) {
    return refuse(
      `This has ${theirs.fields.length} fields. Up to ${MAX_FIELDS} fit, so leave out what you don't need.`,
    );
  }
  return theirs;
};

/** The fields as a record of their examples, for when there is no file at hand. */
export const exampleRecord = ({ fields }: Theirs): FlatRecord =>
  Object.fromEntries(fields.map(({ path, example }) => [path, example ?? null]));
