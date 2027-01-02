import { recordFields, unknownDetail } from "@/lib/automations";
import { mappingGap } from "@/lib/mappings";
import type { Catalogue } from "@/services/automationService";
import {
  isMapping,
  type AgentAnswer,
  type Block,
  type TemplateContent,
  type TemplateInput,
  type TemplateKind,
} from "@/services/templateService";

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
    case "table":
      return { type, columns: ["", ""], rows: [["", ""]] };
    case "line":
      return { type };
  }
};

/** A table with more or fewer columns. What is in the others stays. */
export const withColumns = (
  { columns, rows }: Extract<Block, { type: "table" }>,
  count: number,
): Block & { type: "table" } => {
  const resize = (cells: string[]) => Array.from({ length: count }, (_, index) => cells[index] ?? "");
  return { type: "table", columns: resize(columns), rows: rows.map(resize) };
};

/** One more thing for an agent to say. Its key comes with its name, when it is saved. */
export const newAnswer = (): AgentAnswer => ({ key: "", label: "", type: "text" });

const emptyContent = (kind: TemplateKind, { choices }: Catalogue): TemplateContent => {
  if (isMapping(kind)) return { fields: [] };
  if (kind === "agent") return { instructions: "", answers: [newAnswer()], include: [], readings: [] };
  return {
    blocks: [newBlock("text")],
    // The first of each is the usual one.
    ...(kind === "document" && {
      paper: { size: choices.paper_sizes[0].key, direction: choices.paper_directions[0].key },
    }),
  };
};

/** "What is missing" becomes "what_is_missing", which texts can refer to. Answers that have a key keep it. */
export const withKeys = (answers: AgentAnswer[]): AgentAnswer[] => {
  const taken = new Set(answers.flatMap(({ key }) => key || []));
  return answers.map((answer) => {
    if (answer.key) return answer;
    const word =
      answer.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 50) || "answer";
    let key = word;
    for (let number = 2; taken.has(key); number++) key = `${word}_${number}`;
    taken.add(key);
    return { ...answer, key };
  });
};

export const emptyTemplate = (kind: TemplateKind, catalogue: Catalogue): TemplateInput => ({
  kind,
  name: "",
  module: kind === "import" ? catalogue.imports[0].module : "",
  title: "",
  content: emptyContent(kind, catalogue),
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
    case "table":
      if (!block.rows.length) return "Add a row, or remove the table";
      if (block.columns.some((column) => !column.trim())) return "Give each column of the table a name";
      return block.rows.every((row) => row.some((cell) => cell.trim()))
        ? undefined
        : "Fill in each row of the table, or remove it";
    case "line":
      return undefined;
  }
};

/** Every text of an email or document that can hold details. */
const textsOf = ({ title, content }: TemplateInput): string[] => [
  title,
  content.header ?? "",
  content.footer ?? "",
  content.page ?? "",
  ...(content.blocks ?? []).flatMap((block) => {
    if (block.type === "details") return block.rows.map(({ text }) => text);
    if (block.type === "table") return block.rows.flat();
    return "text" in block ? [block.text] : [];
  }),
];

/** What is missing in the instructions of an agent, or said with a detail that isn't there. */
export const instructionsGap = (catalogue: Catalogue, module: string, instructions = "") => {
  const unknown = [...instructions.matchAll(/\{\{([^{}]+)\}\}/g)].find(
    ([, path]) => !recordFields(catalogue, module).some((field) => field.path === path.trim()),
  );
  return unknown && `There is no detail ${unknown[0]}. Choose it under "Insert a detail".`;
};

const agentGap = ({ instructions, answers = [] }: TemplateContent): string | undefined => {
  if (!instructions?.trim()) return "Tell the agent what to do";
  if (!answers.length) return "Add an answer";
  const labels = answers.map(({ label }) => label.trim().toLowerCase());
  if (labels.some((label) => !label)) return "Give each answer a name";
  if (new Set(labels).size < labels.length) return "Two answers have the same name";
  const open = answers.find(
    ({ type, options = [] }) => type === "choice" && options.filter((one) => one.trim()).length < 2,
  );
  if (open) return `Give "${open.label}" at least two choices`;
  const table = answers.find(({ type, columns = [] }) => type === "table" && !columns.length);
  return table && `Give the table "${table.label}" its columns`;
};

/** In a page the single braces of its looks are no mistake, so only whole details count. */
const pageGap = (page: string, fields: ReturnType<typeof recordFields>) => {
  const places = (page.match(/\{\{[^{}]*\}\}/g) ?? []).join(" ");
  return unknownDetail(places, fields, "This");
};

const GAP = /\[[^[\]\n<>]{2,80}\]/g;

/** What still has to be written by hand, such as "[Reporting manager]". It would go out like that. */
export const findOpenPlaces = (template: TemplateInput): string[] => [
  ...new Set(
    textsOf(template).flatMap(
      (text) =>
        text
          .replace(/<[^>]*>/g, " ")
          .replace(/\{\{[^{}]*\}\}/g, " ")
          .match(GAP) ?? [],
    ),
  ),
];

/** What keeps a template from being shown or saved, or undefined when it is complete. */
export const templateGap = (catalogue: Catalogue, template: TemplateInput): string | undefined => {
  const { kind, module, title, content } = template;
  if (isMapping(kind)) return mappingGap(catalogue, template);
  if (!module) return "Choose what it is about";
  if (kind === "agent") return agentGap(content) ?? instructionsGap(catalogue, module, content.instructions);
  if (!title.trim()) return kind === "email" ? "Write the subject" : "Give the document a title";
  if (content.page) return pageGap(content.page, recordFields(catalogue, module));
  if (!content.blocks?.length) return "Add a part";
  const open = content.blocks.map(blockGap).find(Boolean);
  if (open) return open;
  const known = new Set(listOptions(catalogue, module).map(({ value }) => value));
  if (content.blocks.some((block) => block.type === "list" && !known.has(block.list)))
    return "Choose which list to show";
  return unknownDetail(textsOf(template).join(" "), recordFields(catalogue, module), "This");
};
