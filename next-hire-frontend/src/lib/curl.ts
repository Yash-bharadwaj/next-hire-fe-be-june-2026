import type { FieldKind, FieldPlace, Method, Operation, OperationField, SignIn } from "@/services/connectionTypes";
import { humanize } from "@/lib/status";

/*
 * Reads the examples that systems show in their documentation, such as
 * curl -X POST https://api.example.com/v1/people -H "…" -d '{"name": "Asha"}'
 * and makes an action of them. It happens in the browser, so a key that is in
 * the example goes nowhere until the person saves it.
 */

/** Splits a command into its words, as a terminal does. */
const wordsOf = (command: string): string[] => {
  const words: string[] = [];
  let word = "";
  let isWord = false;
  let quote = "";
  const text = command.replace(/\\\r?\n/g, " ");
  for (let at = 0; at < text.length; at++) {
    const sign = text[at];
    if (quote) {
      if (sign === quote) quote = "";
      else if (sign === "\\" && quote === '"' && /["\\$`]/.test(text[at + 1] ?? "")) word += text[++at];
      else word += sign;
    } else if (sign === "'" || sign === '"') {
      quote = sign;
      isWord = true;
    } else if (/\s/.test(sign)) {
      if (isWord) words.push(word);
      [word, isWord] = ["", false];
    } else {
      word += sign === "\\" ? (text[++at] ?? "") : sign;
      isWord = true;
    }
  }
  return isWord ? [...words, word] : words;
};

const METHODS: Method[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
/** They say how the message travels, which the app does itself. */
const NOT_NEEDED =
  /^(accept|content-.*|user-agent|host|connection|cookie|cache-control|pragma|origin|referer|sec-.*|te)$/i;
export const IS_KEY = /(^|[-_])(api[-_]?key|key|token|secret|auth)$/i;
/** "$TOKEN", "<your key>" and "YOUR_KEY" stand for a key, and aren't one. */
const isPlaceholder = (key: string) => /[<>{}$]|your|xxx|\*\*\*|token$/i.test(key);

const IS_DATE = /^\d{4}-\d{2}-\d{2}/;

const kindOf = (value: unknown): FieldKind => {
  if (Array.isArray(value)) return "list";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "yes_no";
  return typeof value === "string" && IS_DATE.test(value) ? "date" : "text";
};

/** "employee.first_name" is called "First name". */
export const labelFor = (name: string) => {
  const last = name
    .split(".")
    .filter((part) => !/^\d+$/.test(part))
    .at(-1);
  const words = (last ?? name).replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
  const label = humanize(words).toLowerCase();
  return label.charAt(0).toUpperCase() + label.slice(1);
};

export const keyOf = (place: FieldPlace, name: string) => `${place}.${name}`;

export const inputField = (place: FieldPlace, name: string, example?: unknown): OperationField => ({
  key: keyOf(place, name),
  in: place,
  name,
  label: labelFor(name),
  type: kindOf(example),
  ...(place === "path" && { required: true }),
  ...((typeof example === "string" || typeof example === "number") &&
    String(example) !== "" &&
    String(example).length <= 80 && { hint: `Such as ${example}` }),
});

const fixedField = (place: FieldPlace, name: string, value: unknown): OperationField => ({
  key: keyOf(place, name),
  in: place,
  name,
  value,
});

/** Every value of a body with where it is. "lines.0.text" is in the first of a list. */
export const fieldsOfBody = (body: unknown): OperationField[] => {
  const fields: OperationField[] = [];
  const walk = (value: unknown, path: string) => {
    const isListOfValues = Array.isArray(value) && value.length > 0 && value.every((one) => typeof one !== "object");
    if (typeof value === "object" && value !== null && !isListOfValues && Object.keys(value).length) {
      Object.entries(value).forEach(([name, inside]) => walk(inside, path ? `${path}.${name}` : name));
    } else if (path) {
      const changes = isListOfValues || typeof value === "string" || typeof value === "number";
      fields.push(changes ? inputField("body", path, value) : fixedField("body", path, value));
    }
  };
  walk(body, "");
  return fields;
};

/** Only steps into what the body holds itself, never into what all objects share, such as "__proto__". */
const putAt = (inside: Record<string, unknown>, [part, ...rest]: string[], value: unknown) => {
  if (part === "__proto__" || (Array.isArray(inside) && !/^\d{1,2}$/.test(part))) return;
  if (!rest.length) {
    inside[part] = value;
    return;
  }
  const own = Object.prototype.hasOwnProperty.call(inside, part) ? inside[part] : undefined;
  const next = typeof own === "object" && own !== null ? own : /^\d+$/.test(rest[0]) ? [] : {};
  inside[part] = next;
  putAt(next as Record<string, unknown>, rest, value);
};

/** The body that the fields make, with an example or the name of each that is filled in. */
export const exampleBody = (fields: OperationField[]): string => {
  const body: Record<string, unknown> = {};
  for (const { in: place, name, value, label } of fields) {
    if (place !== "body" || !name) continue;
    putAt(body, name.split("."), value === undefined ? `{${label || name}}` : value);
  }
  return JSON.stringify(body, null, 2);
};

/** "/people/:id" and "/people/<id>" are written as "/people/{id}". */
const plainPath = (path: string) =>
  path
    .replace(/%7B/gi, "{")
    .replace(/%7D/gi, "}")
    .replace(/\/:([A-Za-z_]\w*)/g, "/{$1}")
    .replace(/%3C([^/]+?)%3E/gi, (_whole, name: string) => `{${decodeURIComponent(name).replace(/\W+/g, "_")}}`);

const IS_ID = /^(\d+|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

/** "/people/42" is about one person of many, so the number becomes a part that changes. */
const withIds = (path: string) => {
  const examples: Record<string, string> = {};
  const parts = path.split("/").map((part) => {
    if (!IS_ID.test(part)) return part;
    const count = Object.keys(examples).length;
    const name = count ? `id_${count + 1}` : "id";
    examples[name] = part;
    return `{${name}}`;
  });
  return { path: parts.join("/"), examples };
};

/** The names in braces, in their order. */
export const namesInPath = (path: string) => [...path.matchAll(/\{([^{}]+)\}/g)].map(([, name]) => name);

/** The path with a field for every name in it. What was said about one that stays is kept. */
export const withPath = (operation: Operation, path: string, examples: Record<string, string> = {}): Operation => {
  const others = operation.fields.filter((field) => field.in !== "path");
  const own = [...new Set(namesInPath(path))].map(
    (name) =>
      operation.fields.find((field) => field.in === "path" && field.name === name) ??
      inputField("path", name, examples[name]),
  );
  return { ...operation, path, fields: [...own, ...others] };
};

export interface Example {
  /** Of the system itself, such as "https://api.example.com". */
  address: string;
  signIn: SignIn;
  /** The key or password, when the example has a real one. */
  secret: string;
  operation: Operation;
}

const VERBS: Record<Method, string> = {
  GET: "Read",
  POST: "Create",
  PUT: "Replace",
  PATCH: "Change",
  DELETE: "Delete",
};

export const nameFor = (method: Method, path: string) => {
  const last = path
    .split("/")
    .filter((part) => part && !/[{}]/.test(part))
    .at(-1);
  return last ? `${VERBS[method]} ${labelFor(last.replace(/\.\w+$/, "")).toLowerCase()}` : VERBS[method];
};

/** An action from an example. `address` is that of the system when it is known already. */
export const readExample = (text: string, address = ""): Example => {
  const words = wordsOf(text.trim().replace(/^\$\s+/, ""));
  if (!/^https?:/i.test(words[0] ?? "") && words[0] !== "curl") {
    throw new Error("Paste an example that starts with curl, or an address that starts with https://");
  }
  let [method, url, basic, isQuery, isForm] = ["", "", "", false, false];
  const headers: [string, string][] = [];
  const data: string[] = [];
  for (let at = words[0] === "curl" ? 1 : 0; at < words.length; at++) {
    const word = words[at];
    const joined = /^(--[a-z-]+)=([\s\S]*)$/.exec(word) ?? /^(-[XHdu])([\s\S]+)$/.exec(word);
    const name = joined?.[1] ?? word;
    const next = () => joined?.[2] ?? words[++at] ?? "";
    if (name === "-X" || name === "--request") method = next().toUpperCase();
    else if (name === "-H" || name === "--header") {
      const [, header, value] = /^([^:]+):\s*([\s\S]*)$/.exec(next()) ?? [];
      if (header) headers.push([header.trim(), value.trim()]);
    } else if (name === "--json") {
      data.push(next());
    } else if (/^(-d|--data(-raw|-binary|-ascii|-urlencode)?)$/.test(name)) {
      data.push(next());
      if (name === "--data-urlencode") isForm = true;
    } else if (name === "-u" || name === "--user") basic = next();
    else if (name === "-G" || name === "--get") isQuery = true;
    else if (name === "--url") url = next();
    else if (/^(-F|--form)$/.test(name)) throw new Error("This example uploads a file, which isn't possible yet");
    else if (/^(-o|--output|-m|--max-time|-A|--user-agent|-b|--cookie|-e|--referer)$/.test(name)) next();
    else if (!word.startsWith("-") && !url) url = word;
  }
  const isUrl = /^https?:\/\//i.test(url);
  if (!isUrl) throw new Error("There is no address in this example");
  const { origin, pathname, searchParams, href } = new URL(url);

  let signIn: SignIn = { type: "none" };
  let secret = "";
  const sign = (next: SignIn, key: string) => {
    signIn = next;
    secret = isPlaceholder(key) ? "" : key;
  };
  const fields: OperationField[] = [];
  if (basic) {
    const [username, ...rest] = basic.split(":");
    sign({ type: "basic", username: isPlaceholder(username) ? "" : username }, rest.join(":"));
  }
  for (const [name, value] of headers) {
    const [, scheme, key] = /^(bearer|basic)\s+(.+)$/i.exec(value) ?? [];
    if (/^authorization$/i.test(name) && scheme?.toLowerCase() === "bearer") sign({ type: "bearer" }, key);
    else if (/^authorization$/i.test(name) && scheme) sign({ type: "basic", username: "" }, "");
    else if (/^authorization$/i.test(name) || IS_KEY.test(name)) sign({ type: "header", name }, value);
    else if (!NOT_NEEDED.test(name)) fields.push(fixedField("header", name, value));
  }
  const addQuery = (name: string, value: string) => {
    if (signIn.type === "none" && IS_KEY.test(name)) sign({ type: "query", name }, value);
    else fields.push(value ? fixedField("query", name, value) : inputField("query", name));
  };
  searchParams.forEach((value, name) => addQuery(name, value));

  const whole = data.join("&");
  if (isQuery) new URLSearchParams(whole).forEach((value, name) => addQuery(name, value));
  else if (whole) {
    let body: unknown;
    try {
      body = isForm ? undefined : JSON.parse(whole);
    } catch {
      if (/^\s*[[{]/.test(whole)) throw new Error("The data in this example isn't valid JSON");
    }
    if (Array.isArray(body)) throw new Error("A list as the whole message isn't possible yet");
    isForm = body === undefined;
    if (isForm) new URLSearchParams(whole).forEach((value, name) => fields.push(inputField("body", name, value)));
    else fields.push(...fieldsOfBody(body));
  }
  const wanted = METHODS.find((known) => known === method) ?? (whole && !isQuery ? "POST" : "GET");

  const known = address.trim().replace(/\/$/, "");
  const isKnown = !!known && href.startsWith(`${known}/`);
  const { path, examples } = withIds(plainPath(isKnown ? href.slice(known.length).split(/[?#]/)[0] : pathname));
  const operation = withPath(
    { key: "", name: nameFor(wanted, path), method: wanted, path: "", fields, ...(isForm && { format: "form" }) },
    path === "/" ? "" : path,
    examples,
  );
  return { address: isKnown ? known : origin, signIn, secret, operation };
};
