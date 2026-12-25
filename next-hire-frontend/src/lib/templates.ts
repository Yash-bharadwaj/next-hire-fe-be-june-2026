import { recordFields, unknownDetail } from "@/lib/automations";
import { mappingGap } from "@/lib/mappings";
import type { Catalogue } from "@/services/automationService";
import { isMapping, type Block, type TemplateInput, type TemplateKind } from "@/services/templateService";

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

export const emptyTemplate = (kind: TemplateKind, { choices, imports }: Catalogue): TemplateInput => ({
  kind,
  name: "",
  module: kind === "import" ? imports[0].module : "",
  title: "",
  content: isMapping(kind)
    ? { fields: [] }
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

/** Every text of an email or document that can hold details. */
const textsOf = ({ title, content }: TemplateInput): string[] => [
  title,
  content.header ?? "",
  content.footer ?? "",
  ...(content.blocks ?? []).flatMap((block) => {
    if (block.type === "details") return block.rows.map(({ text }) => text);
    return "text" in block ? [block.text] : [];
  }),
];

/** What keeps a template from being shown or saved, or undefined when it is complete. */
export const templateGap = (catalogue: Catalogue, template: TemplateInput): string | undefined => {
  const { kind, module, title, content } = template;
  if (isMapping(kind)) return mappingGap(catalogue, template);
  if (!module) return "Choose what it is about";
  if (!title.trim()) return kind === "email" ? "Write the subject" : "Give the document a title";
  if (!content.blocks?.length) return "Add a part";
  const open = content.blocks.map(blockGap).find(Boolean);
  if (open) return open;
  const known = new Set(listOptions(catalogue, module).map(({ value }) => value));
  if (content.blocks.some((block) => block.type === "list" && !known.has(block.list)))
    return "Choose which list to show";
  return unknownDetail(textsOf(template).join(" "), recordFields(catalogue, module), "This");
};
