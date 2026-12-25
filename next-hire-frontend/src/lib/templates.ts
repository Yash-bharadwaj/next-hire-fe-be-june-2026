import { fieldsOf, recordFields, unknownDetail, type FieldInfo } from "@/lib/automations";
import type { Catalogue } from "@/services/automationService";
import type { Block, MappingField, TemplateInput, TemplateKind } from "@/services/templateService";

/** What a new part of a template starts with. */
export const newBlock = (type: Block["type"]): Block => {
  switch (type) {
    case "heading":
    case "text":
    case "code":
      return { type, text: "" };
    case "details":
      return { type, rows: [{ label: "", text: "" }] };
    case "list":
      return { type, list: "" };
    case "line":
      return { type };
  }
};

export const emptyTemplate = (kind: TemplateKind, { choices }: Catalogue): TemplateInput => ({
  kind,
  name: "",
  module: "",
  title: "",
  content:
    kind === "mapping"
      ? { fields: [{ name: "", text: "" }] }
      : {
          blocks: [newBlock("text")],
          // The first of each is the usual one.
          ...(kind === "document" && {
            paper: { size: choices.paper_sizes[0].key, direction: choices.paper_directions[0].key },
          }),
        },
});

/** The lists that a template about this module can show: records that belong to it, and details with several entries. */
export const listOptions = (catalogue: Catalogue, module: string) => [
  ...catalogue.lists.filter((list) => list.module === module).map(({ key, label }) => ({ value: key, label })),
  ...recordFields(catalogue, module)
    .filter(({ type }) => type === "list")
    .map(({ path, fullLabel }) => ({ value: path, label: fullLabel })),
];

const blockGap = (block: Block): string | undefined => {
  switch (block.type) {
    case "heading":
      return block.text.trim() ? undefined : "Write the heading, or remove it";
    case "text":
      return block.text.trim() ? undefined : "Write the text, or remove it";
    case "code":
      return block.text.trim() ? undefined : "Choose what the QR code opens";
    case "list":
      return block.list ? undefined : "Choose which list to show";
    case "details":
      if (!block.rows.length) return "Add a row, or remove the details";
      return block.rows.every(({ label, text }) => label.trim() && text.trim())
        ? undefined
        : "Finish each row of the details, or remove it";
    case "line":
      return undefined;
  }
};

/** Every text of a template that can hold details. */
const textsOf = ({ title, content }: TemplateInput): string[] => [
  title,
  content.header ?? "",
  content.footer ?? "",
  ...(content.fields ?? []).map(({ text }) => text),
  ...(content.blocks ?? []).flatMap((block) => {
    if (block.type === "details") return block.rows.map(({ text }) => text);
    return "text" in block ? [block.text] : [];
  }),
];

/** What keeps a template from being shown or saved, or undefined when it is complete. */
export const templateGap = (catalogue: Catalogue, template: TemplateInput): string | undefined => {
  const { kind, module, title, content } = template;
  if (!module) return "Choose what it is about";
  if (kind === "mapping") {
    const { fields = [] } = content;
    if (!fields.length) return "Add a field";
    if (!fields.every(({ name, text }) => name.trim() && text.trim())) return "Finish each field, or remove it";
  } else {
    if (!title.trim()) return kind === "email" ? "Write the subject" : "Give the document a title";
    if (!content.blocks?.length) return "Add a part";
    const open = content.blocks.map(blockGap).find(Boolean);
    if (open) return open;
    const known = new Set(listOptions(catalogue, module).map(({ value }) => value));
    if (content.blocks.some((block) => block.type === "list" && !known.has(block.list)))
      return "Choose which list to show";
  }
  return unknownDetail(textsOf(template).join(" "), recordFields(catalogue, module), "This");
};

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Our detail that most likely goes under a receiver's name: "employee.firstName" gets the first name. */
const guessDetail = (name: string, fields: FieldInfo[]): string => {
  const [written, before = ""] = name.split(".").reverse().map(plain);
  const last = written.replace(/^e?mail(address)?$/, "email");
  const same = fields.filter((field) => plain(field.name) === last || plain(field.label) === last);
  const whole = fields.find(({ path }) => plain(path) === before + last || plain(path) === last);
  const found = whole ?? same[0];
  return found ? `{{${found.path}}}` : "";
};

/** Every name in an example, with a dot between a field and the one it is inside of. */
const namesIn = (example: unknown, inside = ""): string[] => {
  if (typeof example !== "object" || example === null || Array.isArray(example)) return inside ? [inside] : [];
  return Object.entries(example).flatMap(([name, value]) => namesIn(value, inside ? `${inside}.${name}` : name));
};

/** The fields of a mapping that makes what a receiver gave as its example, or undefined when that isn't valid JSON. */
export const fieldsFromExample = (
  example: string,
  catalogue: Catalogue,
  module: string,
): MappingField[] | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(example);
  } catch {
    return undefined;
  }
  // Its own details first, because "email" of a placement can't be that of the job.
  const fields = [...fieldsOf(catalogue, module), ...recordFields(catalogue, module)];
  const names = namesIn(Array.isArray(parsed) ? parsed[0] : parsed);
  return names.length ? names.map((name) => ({ name, text: guessDetail(name, fields) })) : undefined;
};
