import { choiceLabel, recordFields, unknownDetail, type FieldInfo } from "@/lib/automations";
import type { Catalogue, FieldType } from "@/services/automationService";
import type { MappedField, TemplateInput, TheirFile, TheirValue, Theirs } from "@/services/templateService";

/** A mapping links the fields of a source to those of a target. One of the two is ours, the other is theirs. */

/** As many as the server takes. */
export const MAX_LINKS = 60;

export interface TargetField {
  name: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
  isRequired?: boolean;
  /** What a new record gets when nothing is linked. */
  usual?: string;
  hint?: string;
}

const PLACE = /\{\{([^{}]+)\}\}/g;

/** The fields that a text gets its value from. */
export const pathsIn = (text: string): string[] => [...text.matchAll(PLACE)].map(([, path]) => path.trim());

export const placeFor = (path: string) => `{{${path}}}`;

/** Their fields, in the shape that texts with details use. */
const theirDetails = ({ fields }: Theirs): FieldInfo[] =>
  fields.map(({ path, type, options }) => ({
    name: path,
    label: path,
    path,
    fullLabel: path,
    type,
    ...(options && { options }),
  }));

/** What values come from: their fields when data comes in, our details when it goes out. */
export const sourceFields = (catalogue: Catalogue, { kind, module, content }: TemplateInput): FieldInfo[] => {
  if (kind === "mapping") return recordFields(catalogue, module);
  return content.theirs ? theirDetails(content.theirs) : [];
};

const toChoices = (options: string[] | undefined, nameOf: (value: string) => string) =>
  options && { options: options.map((value) => ({ value, label: nameOf(value) })) };

/** What values go to: our fields when data comes in, their names when it goes out. */
export const targetFields = (catalogue: Catalogue, { kind, module, content }: TemplateInput): TargetField[] => {
  if (kind === "import") {
    const target = catalogue.imports.find((one) => one.module === module);
    return (target?.fields ?? []).map(({ options, usual, ...field }) => {
      const nameOf = (value: string) => choiceLabel(`${module}.${field.name}`, value);
      return {
        ...field,
        ...toChoices(options, nameOf),
        ...(usual && { usual: options ? nameOf(usual) : usual }),
      };
    });
  }
  const known = (content.theirs?.fields ?? []).map(({ path, type, required, options }) => ({
    name: path,
    label: path,
    type,
    isRequired: required,
    ...toChoices(options, (value) => value),
  }));
  // Names that someone wrote themselves, without a file.
  const written = (content.fields ?? []).filter(({ name }) => !known.some((field) => field.name === name));
  return [...known, ...written.map(({ name }) => ({ name, label: name, type: "text" as const }))];
};

/** Whether anything goes into a field. */
export const isFilled = ({ text, otherwise }: MappedField) => !!text.trim() || !!otherwise?.trim();

/** A field with some of it changed. What was left empty is taken out again. */
export const withField = (fields: MappedField[], name: string, changes: Partial<MappedField>): MappedField[] => {
  const known = fields.find((field) => field.name === name);
  const changed = { text: "", ...known, ...changes, name };
  return known ? fields.map((field) => (field === known ? changed : field)) : [...fields, changed];
};

export const withoutField = (fields: MappedField[], name: string) => fields.filter((field) => field.name !== name);

/** A mapping as it is saved: only the fields that something goes into, and only complete words to translate. */
export const tidy = (template: TemplateInput): TemplateInput => ({
  ...template,
  content: {
    ...template.content,
    fields: (template.content.fields ?? []).filter(isFilled).map(({ values, ...field }) => {
      const complete = values?.filter(({ from, to }) => from.trim() && to.trim());
      return { ...field, ...(complete?.length && { values: complete }) };
    }),
  },
});

/** Takes over a file: what was linked stays where it still fits, and what is new gets the server's suggestions. */
export const withFile = (template: TemplateInput, { theirs, fields, key }: TheirFile): TemplateInput => {
  const paths = new Set(theirs.fields.map(({ path }) => path));
  const stillFits = (field: MappedField) =>
    template.kind === "import"
      ? isFilled(field) && pathsIn(field.text).every((path) => paths.has(path))
      : !!field.text.trim() && paths.has(field.name);
  const kept = (template.content.fields ?? []).filter(stillFits);
  const added = fields.filter((field) => isFilled(field) && !kept.some(({ name }) => name === field.name));
  const known = template.content.key;
  const chosen = known && paths.has(known) ? known : (key ?? undefined);
  return {
    ...template,
    content: {
      theirs,
      fields: [...kept, ...added].slice(0, MAX_LINKS),
      ...(template.kind === "import" && chosen && { key: chosen }),
    },
  };
};

/** What keeps a mapping from being saved, or undefined when it is complete. */
export const mappingGap = (catalogue: Catalogue, template: TemplateInput): string | undefined => {
  const { kind, module, content } = template;
  const isImport = kind === "import";
  if (!module) return isImport ? "Choose the target" : "Choose the source";
  if (isImport && !content.theirs) return "Add the source: a JSON example or its schema";
  const fields = (content.fields ?? []).filter(isFilled);
  const empty = targetFields(catalogue, template).find(
    ({ name, isRequired }) => isRequired && !fields.some((field) => field.name === name),
  );
  if (empty) return `Link the target field "${empty.label}". It can't be left empty`;
  if (!fields.length) return "Link a field";
  if (fields.length > MAX_LINKS) return `A mapping can have up to ${MAX_LINKS} fields. This has ${fields.length}`;
  const texts = fields.map(({ text }) => text).join(" ");
  return unknownDetail(texts, sourceFields(catalogue, template), "The source");
};

/** A value as a person reads it. */
export const shownValue = (value: TheirValue | undefined): string => {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
};

/** Where records are in a file, in words. */
export const listName = (path: string) => {
  if (path === "") return "The whole file is one";
  return path === "[]" ? "The file is a list" : `The list "${path}"`;
};

/** "2 added, 1 updated", or nothing when no record was used. */
export const inCounts = ({ added, updated, unchanged }: { added: number; updated: number; unchanged: number }) =>
  [added && `${added} added`, updated && `${updated} updated`, unchanged && `${unchanged} unchanged`]
    .filter(Boolean)
    .join(", ");
