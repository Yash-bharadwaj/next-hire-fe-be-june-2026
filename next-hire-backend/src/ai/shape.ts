import type { ObjectShape, Shape } from "./types";

type Schema = Record<string, unknown>;

/** What stands for "I don't know" where a model has to choose one of several words. */
const NOT_KNOWN = "not known";

/** Added to the rules of every question: each model may leave a field open in one way only, and small ones get codes wrong. */
export const HOW_TO_ANSWER = `Fill in every field. Where something is not known, use null, an empty text or "${NOT_KNOWN}", whichever the field allows.
Write letters such as ö, é or ш as they are, never as a code.`;

/**
 * As JSON Schema, in the strict form: every field is named and none may be
 * added. Anthropic takes at most 16 fields that can be null, so only numbers
 * can be; the others have a word or an empty text for what isn't known.
 */
export const toJsonSchema = (shape: Shape): Schema => {
  const about = shape.about && { description: shape.about };
  switch (shape.type) {
    case "text":
      return { type: "string", ...about };
    case "number":
      return { type: ["number", "null"], ...about };
    case "yes_no":
      return { type: "string", enum: ["yes", "no", NOT_KNOWN], ...about };
    case "choice":
      return { type: "string", enum: [...shape.options, NOT_KNOWN], ...about };
    case "list":
      return { type: "array", items: toJsonSchema(shape.of), ...about };
    case "object":
      return {
        type: "object",
        properties: Object.fromEntries(Object.entries(shape.fields).map(([key, field]) => [key, toJsonSchema(field)])),
        required: Object.keys(shape.fields),
        additionalProperties: false,
        ...about,
      };
  }
};

/** As the part of OpenAPI's schema that Google takes. */
export const toGoogleSchema = (shape: Shape, mayBeEmpty = false): Schema => {
  const more = { ...(mayBeEmpty && { nullable: true }), ...(shape.about && { description: shape.about }) };
  switch (shape.type) {
    case "text":
      return { type: "STRING", ...more };
    case "number":
      return { type: "NUMBER", ...more };
    case "yes_no":
      return { type: "BOOLEAN", ...more };
    case "choice":
      return { type: "STRING", format: "enum", enum: [...shape.options], ...more };
    case "list":
      return { type: "ARRAY", items: toGoogleSchema(shape.of), ...(shape.about && { description: shape.about }) };
    case "object":
      return {
        type: "OBJECT",
        properties: Object.fromEntries(
          Object.entries(shape.fields).map(([key, field]) => [key, toGoogleSchema(field, true)]),
        ),
        required: Object.keys(shape.fields),
        propertyOrdering: Object.keys(shape.fields),
        ...(shape.about && { description: shape.about }),
      };
  }
};

const asNumber = (value: unknown): number | null => {
  if (typeof value === "string" && !value.trim()) return null;
  const number = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) ? number : null;
};

const YES_OR_NO = new Map([
  ["true", true],
  ["yes", true],
  ["false", false],
  ["no", false],
]);

/**
 * What a model wrote, brought into the shape that was asked for. No provider
 * promises that for every model, so what doesn't fit is left empty here.
 */
export const fit = (shape: Shape, value: unknown): unknown => {
  switch (shape.type) {
    case "text":
      return typeof value === "string" || typeof value === "number" ? String(value).trim() || null : null;
    case "number":
      return asNumber(value);
    case "yes_no":
      return YES_OR_NO.get(String(value).trim().toLowerCase()) ?? null;
    case "choice": {
      const wanted = String(value ?? "")
        .trim()
        .toLowerCase();
      return shape.options.find((option) => option.toLowerCase() === wanted) ?? null;
    }
    case "list":
      return Array.isArray(value) ? value.map((one) => fit(shape.of, one)).filter((one) => one !== null) : [];
    case "object": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
      const given = value as Record<string, unknown>;
      return Object.fromEntries(Object.entries(shape.fields).map(([key, field]) => [key, fit(field, given[key])]));
    }
  }
};

/** Finds the object in what a model wrote, which some wrap in a line of text or a code block. */
export const readAnswer = (shape: ObjectShape, text: string): Record<string, unknown> | null => {
  const from = text.indexOf("{");
  const to = text.lastIndexOf("}");
  if (from < 0 || to < from) return null;
  try {
    const given: unknown = JSON.parse(text.slice(from, to + 1));
    const isKnown = Object.keys(shape.fields).some((key) => key in (given as object));
    return isKnown ? (fit(shape, given) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};
