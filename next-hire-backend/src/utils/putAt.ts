type Inside = Record<string, unknown>;

/**
 * Puts a value where its name says: "lines.0.text" is the text of the first of
 * the lines. People choose these names, so it only ever steps into what the
 * body holds itself, never into what every object of the server shares, such as
 * "__proto__" or "hasOwnProperty". False: the name doesn't fit in this body.
 */
export const putAt = (body: Inside, name: string, value: unknown): boolean => {
  const path = name.split(".");
  let inside: unknown = body;
  for (const [index, part] of path.entries()) {
    if (typeof inside !== "object" || inside === null) return false;
    if (part === "__proto__" || (Array.isArray(inside) && !/^\d{1,2}$/.test(part))) return false;
    const holder = inside as Inside;
    if (index === path.length - 1) holder[part] = value;
    else if (!Object.prototype.hasOwnProperty.call(holder, part)) {
      holder[part] = /^\d+$/.test(path[index + 1]) ? [] : {};
    }
    inside = holder[part];
  }
  return true;
};

/** Reads what is at such a name, or undefined when there is nothing. */
export const valueAt = (from: unknown, name: string): unknown =>
  name
    .split(".")
    .reduce<unknown>(
      (inside, part) =>
        typeof inside === "object" && inside !== null && Object.prototype.hasOwnProperty.call(inside, part)
          ? (inside as Inside)[part]
          : undefined,
      from,
    );
