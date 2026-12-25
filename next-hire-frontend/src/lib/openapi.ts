import { inputField, IS_KEY, keyOf, labelFor, nameFor, withPath } from "@/lib/curl";
import type { FieldKind, Method, Operation, OperationField, SignIn } from "@/services/connectionTypes";

/*
 * Reads the file in which a system describes its whole API: OpenAPI 3, or the
 * older Swagger 2, as JSON or YAML. Every action in it becomes one that can be
 * added to an integration. It happens in the browser, and nothing is sent.
 */

type Node = Record<string, unknown>;

/** An action of the file, with the part of the system that it belongs to. */
export interface FoundOperation extends Operation {
  group: string;
}

export interface SystemDescription {
  name: string;
  /** Empty when the file doesn't say where the system is. */
  address: string;
  signIn: SignIn;
  operations: FoundOperation[];
  /** How many were left out, because they send files or something else that isn't possible yet. */
  leftOut: number;
}

const METHODS: Method[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
/** The most that the server takes for one action. */
const MAX_FIELDS = 100;
const LONGEST_SCOPE = 1000;
const MAX_DEPTH = 5;
const MAX_REFERENCES = 20;

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && !Array.isArray(value);
const nodeOf = (value: unknown): Node => (isNode(value) ? value : {});
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const own = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null && Object.prototype.hasOwnProperty.call(value, name)
    ? (value as Node)[name]
    : undefined;

/** The first sentence, without the marks and links of the documentation. */
const inShort = (text: unknown, longest: number): string => {
  const plain = textOf(text)
    .replace(/<[^>]*>/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const sentence = /^.*?(?<!\b(e\.g|i\.e|etc))[.!?](?=\s|$)/.exec(plain)?.[0] ?? plain;
  return sentence.length > longest ? `${sentence.slice(0, longest - 1).trimEnd()}…` : sentence;
};

const parse = async (text: string): Promise<Node> => {
  let found: unknown;
  try {
    // Only loaded for a file that isn't JSON.
    found = /^\s*\{/.test(text) ? JSON.parse(text) : (await import("yaml")).parse(text);
  } catch {
    throw new Error("This file is neither valid JSON nor valid YAML");
  }
  if (!isNode(found) || !isNode(found.paths) || !(found.openapi || found.swagger)) {
    throw new Error("This isn't an OpenAPI or Swagger file. Look in the documentation of the system for one.");
  }
  return found;
};

/** Follows "#/components/schemas/Person" to what it stands for. */
const readerOf = (file: Node) => (value: unknown) => {
  let found = value;
  for (let count = 0; count < MAX_REFERENCES && typeof own(found, "$ref") === "string"; count++) {
    const reference = own(found, "$ref") as string;
    // Another file isn't here to look into.
    if (!reference.startsWith("#/")) return {};
    found = reference
      .slice(2)
      .split("/")
      .map((part) => decodeURIComponent(part).replace(/~1/g, "/").replace(/~0/g, "~"))
      .reduce<unknown>(own, file);
  }
  return nodeOf(found);
};
type Reader = ReturnType<typeof readerOf>;

/** A schema with everything that it is put together from. Of a choice, the first is taken. */
const wholeSchema = (value: unknown, read: Reader, depth = 0): Node => {
  const schema = read(value);
  if (depth > MAX_DEPTH) return schema;
  const isReal = (one: unknown) => read(one).type !== "null";
  const [choice] = [...listOf(schema.oneOf), ...listOf(schema.anyOf)].filter(isReal);
  const parts = [...listOf(schema.allOf), ...(choice ? [choice] : [])].map((one) => wholeSchema(one, read, depth + 1));
  if (!parts.length) return schema;
  const all = [...parts, schema];
  return {
    ...Object.assign({}, ...all),
    properties: Object.assign({}, ...all.map(({ properties }) => nodeOf(properties))),
    required: all.flatMap(({ required }) => listOf(required)),
  };
};

const kindOf = ({ type, format, items, properties, enum: options }: Node): FieldKind | "object" => {
  const name = Array.isArray(type) ? type.find((one) => one !== "null") : type;
  if (name === "integer" || name === "number") return "number";
  if (name === "boolean") return "yes_no";
  if (name === "array" || (!name && items)) return "list";
  if (name === "object" || (!name && properties && !options)) return "object";
  return format === "date" || format === "date-time" ? "date" : "text";
};

const LONG_TEXT = 300;

/** What a person sees of a value: what to fill in, and what is allowed. */
const fieldFor = (place: "path" | "query" | "body", name: string, schema: Node, about: Node, isNeeded: boolean) => {
  const kind = kindOf(schema);
  const options = listOf(schema.enum).filter(
    (one) => one !== "" && (typeof one === "string" || typeof one === "number"),
  );
  const example = about.example ?? schema.example ?? listOf(schema.examples)[0];
  const hint =
    options.length > 0 && options.join(", ").length <= 180
      ? `One of: ${options.join(", ")}`
      : inShort(about.description ?? schema.description, 200);
  return {
    ...inputField(place, name, typeof example === "object" ? undefined : example),
    type: kind === "object" ? "text" : kind,
    ...(hint && { hint }),
    ...(isNeeded && { required: true }),
    ...(kind === "text" && Number(schema.maxLength) > LONG_TEXT && { long: true }),
  } satisfies OperationField;
};

const FITS_IN_NAME = /^[A-Za-z_$][\w$-]*$/;

/** Every value of a message. "lines.0.text" is in the first of a list. */
const bodyFields = (body: unknown, read: Reader, isForm: boolean): OperationField[] => {
  const fields: OperationField[] = [];
  const walk = (schema: Node, path: string, isNeeded: boolean, parents: unknown[]) => {
    const needed = listOf(schema.required);
    for (const [name, value] of Object.entries(nodeOf(schema.properties))) {
      if (name === "__proto__" || !(isForm || FITS_IN_NAME.test(name))) continue;
      const inside = wholeSchema(value, read);
      // What the system fills in itself.
      if (inside.readOnly === true) continue;
      const full = path ? `${path}.${name}` : name;
      const isRequired = isNeeded && needed.includes(name);
      const items = kindOf(inside) === "list" ? wholeSchema(inside.items, read) : undefined;
      const deeper = kindOf(inside) === "object" ? inside : items && kindOf(items) === "object" ? items : undefined;
      const only = inside.const ?? (listOf(inside.enum).length === 1 ? listOf(inside.enum)[0] : undefined);
      if (only !== undefined) {
        // Nobody has to choose. In something that can stay out it stays out too.
        if (isRequired) fields.push({ key: keyOf("body", full), in: "body", name: full, value: only });
      } else if (!deeper) {
        fields.push(fieldFor("body", full, inside, inside, isRequired));
      } else if (!isForm && parents.length < MAX_DEPTH && !parents.includes(deeper.properties)) {
        // Something that holds itself, such as a folder in a folder, is only opened once.
        walk(deeper, items ? `${full}.0` : full, isRequired, [...parents, deeper.properties]);
      }
    }
  };
  const whole = wholeSchema(body, read);
  walk(whole, "", true, [whole.properties]);
  return fields;
};

/** What an action sends, or nothing when the app can't send that. */
const messageOf = (operation: Node, parameters: Node[], consumes: unknown[], read: Reader) => {
  const old = parameters.find((one) => one.in === "body");
  if (old) return { schema: old.schema, isForm: false };
  const inForm = parameters.filter((one) => one.in === "formData");
  if (inForm.length) {
    if (
      inForm.some(({ type }) => type === "file") ||
      (consumes.length === 1 && consumes[0] === "multipart/form-data")
    ) {
      return undefined;
    }
    const properties = Object.fromEntries(inForm.map((one) => [textOf(one.name), one]));
    const required = inForm.filter((one) => one.required === true).map(({ name }) => name);
    return { schema: { properties, required }, isForm: true };
  }
  const body = read(operation.requestBody);
  const kinds = Object.entries(nodeOf(body.content));
  if (!kinds.length) return { schema: {}, isForm: false };
  const json = kinds.find(([kind]) => /[/+]json\b/i.test(kind) || kind === "*/*");
  const form = kinds.find(([kind]) => /x-www-form-urlencoded/i.test(kind));
  const chosen = json ?? form;
  return chosen && { schema: nodeOf(chosen[1]).schema, isForm: !json };
};

/** The key to sign in with that the file asks for. */
const signInOf = (file: Node, read: Reader): SignIn => {
  const schemes = { ...nodeOf(file.securityDefinitions), ...nodeOf(nodeOf(file.components).securitySchemes) };
  const asked = [file, ...Object.values(nodeOf(file.paths)).flatMap((path) => Object.values(nodeOf(path)))]
    .flatMap((one) => listOf(nodeOf(one).security))
    .flatMap((one) => Object.keys(nodeOf(one)));
  const wanted = [...new Set([...asked, ...Object.keys(schemes)])].map((name) => read(own(schemes, name)));
  for (const scheme of wanted) {
    const type = textOf(scheme.type);
    const kind = type === "http" ? textOf(scheme.scheme).toLowerCase() : type;
    if (kind === "bearer" || kind === "openIdConnect") return { type: "bearer" };
    if (kind === "basic") return { type: "basic", username: "" };
    if (kind === "apiKey" && scheme.in === "header") return { type: "header", name: textOf(scheme.name) };
    if (kind === "apiKey" && scheme.in === "query") return { type: "query", name: textOf(scheme.name) };
    if (kind === "oauth2") {
      const flow = scheme.flow === "application" ? scheme : nodeOf(nodeOf(scheme.flows).clientCredentials);
      const token_url = textOf(flow.tokenUrl);
      if (!/^https?:/.test(token_url)) return { type: "bearer" };
      const scope = Object.keys(nodeOf(flow.scopes)).join(" ");
      return { type: "client", token_url, client_id: "", ...(scope.length <= LONGEST_SCOPE && { scope }) };
    }
  }
  return { type: "none" };
};

const addressOf = (file: Node): string => {
  const [server] = listOf(file.servers).map(nodeOf);
  const url = server
    ? textOf(server.url).replace(/\{([^{}]+)\}/g, (_whole, name: string) =>
        String(nodeOf(own(server.variables, name)).default ?? ""),
      )
    : file.host
      ? `${listOf(file.schemes).includes("https") || !file.schemes ? "https" : listOf(file.schemes)[0]}://${textOf(file.host)}${textOf(file.basePath)}`
      : "";
  return /^https?:\/\/[^/]/i.test(url) ? url.replace(/\/+$/, "") : "";
};

/** What a header always has. Those that differ each time can't be filled in, because a detail could break them. */
const headerFields = (parameters: Node[], schemaOf: (parameter: Node) => Node): OperationField[] =>
  parameters.flatMap((one) => {
    const name = textOf(one.name);
    const isOurs = /^(accept|authorization|content-.*|user-agent)$/i.test(name) || IS_KEY.test(name);
    if (one.in !== "header" || one.required !== true || isOurs) return [];
    const schema = schemaOf(one);
    const value = schema.const ?? schema.default ?? listOf(schema.enum)[0] ?? one.example ?? schema.example ?? "";
    return [{ key: keyOf("header", name), in: "header" as const, name, value: String(value) }];
  });

export const readDescription = async (text: string): Promise<SystemDescription> => {
  const file = await parse(text);
  const read = readerOf(file);
  const signIn = signInOf(file, read);
  // In the older kind of file, a parameter is its own schema.
  const schemaOf = (parameter: Node) => wholeSchema(parameter.schema ?? parameter, read);
  const operations: FoundOperation[] = [];
  let leftOut = 0;
  for (const [path, value] of Object.entries(nodeOf(file.paths))) {
    const place = read(value);
    for (const method of METHODS) {
      const operation = own(place, method.toLowerCase());
      if (!isNode(operation)) continue;
      const parameters = [
        ...new Map(
          [...listOf(place.parameters), ...listOf(operation.parameters)]
            .map(read)
            .map((one) => [`${String(one.in)} ${String(one.name)}`, one]),
        ).values(),
      ];
      const message = messageOf(operation, parameters, listOf(operation.consumes ?? file.consumes), read);
      const isList = message && kindOf(wholeSchema(message.schema, read)) === "list";
      if (!path.startsWith("/") || /[?#\s]/.test(path) || !message || isList) {
        leftOut += 1;
        continue;
      }
      const isKey = (one: Node) => signIn.type === "query" && one.name === signIn.name;
      const inAddress = parameters
        .filter((one) => (one.in === "path" || one.in === "query") && !isKey(one))
        .filter((one) => textOf(one.name) && !/[{}]/.test(textOf(one.name)))
        .map((one) =>
          fieldFor(
            one.in === "path" ? "path" : "query",
            textOf(one.name),
            schemaOf(one),
            one,
            one.in === "path" || one.required === true,
          ),
        );
      const inBody = method === "GET" ? [] : bodyFields(message.schema, read, message.isForm);
      const fields = [...inAddress, ...headerFields(parameters, schemaOf), ...inBody];
      // What is needed comes first, also when not everything fits.
      const isNeeded = (field: OperationField) => field.required || field.value !== undefined;
      const sorted = [...fields.filter(isNeeded), ...fields.filter((field) => !isNeeded(field))].slice(0, MAX_FIELDS);
      const name =
        inShort(operation.summary, 80) ||
        labelFor(textOf(operation.operationId).replace(/[./]/g, " ")) ||
        nameFor(method, path);
      operations.push({
        ...withPath(
          {
            key: "",
            name: name.replace(/\.$/, "").slice(0, 80),
            method,
            path: "",
            fields: sorted,
            ...(message.isForm && inBody.length > 0 && { format: "form" as const }),
          },
          path.replace(/\/$/, ""),
        ),
        group: textOf(listOf(operation.tags)[0]),
      });
    }
  }
  if (!operations.length) throw new Error("There is nothing in this file that can be used");
  const name = textOf(nodeOf(file.info).title).slice(0, 120);
  return { name, address: addressOf(file), signIn, operations, leftOut };
};
