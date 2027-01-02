import { AutomationTemplate } from "../models";
import { putAt } from "../utils/putAt";
import { buildContext } from "./context";
import { findList, MODULES, plainFields, type ModuleKey } from "./catalogue";
import { applyRules } from "./mappings/changes";
import { escape } from "./documents/html";
import { createFiller, fillPlaces, nameOf, type Filler } from "./texts";
import type {
  AutomationContext,
  FilledBlock,
  FilledDocument,
  FilledPlace,
  MappingContent,
  TemplateContent,
  TheirValue,
} from "./types";

/** More would make a document that nobody reads, or an email that nobody receives. */
const LONGEST_LIST = 100;

/** The record whose details fill a template. */
export interface Source {
  module: ModuleKey;
  recordId: string;
  context: AutomationContext;
  timeZone?: string;
}

/** "Status" in a table about submissions needs no "Submission:" before it. */
const columnName = (path: string) => {
  const [part, name] = path.split(".");
  return MODULES[part as ModuleKey].fields.find((field) => field.name === name)?.label ?? path;
};

const readList = async (path: string, { module, recordId, context, timeZone }: Source): Promise<FilledBlock> => {
  const list = findList(path);
  if (!list) {
    const [part, name] = path.split(".");
    const entries = context[part]?.[name];
    return { type: "bullets", items: Array.isArray(entries) ? entries.slice(0, LONGEST_LIST).map(String) : [] };
  }
  const columns = list.columns.map(columnName);
  if (list.module !== module) return { type: "table", columns, rows: [] };
  const records = await MODULES[list.of].model.findAll({
    where: { [list.link]: recordId },
    order: [[list.sort, "ASC"]],
    limit: LONGEST_LIST,
  });
  const rows = await Promise.all(
    records.map(async (record) => {
      const own = plainFields(list.of, (name) => record.get(name));
      const { fill } = createFiller(
        list.of,
        await buildContext(list.of, record.get("id") as string, own, {}),
        timeZone,
      );
      return list.columns.map((column) => fill(`{{${column}}}`));
    }),
  );
  return { type: "table", columns, rows };
};

const listName = (module: ModuleKey, path: string) => findList(path)?.label ?? nameOf(module, path);

/** The finished email or document, and what filled each of its places. */
export const fillTemplate = async (
  { title, content }: { title: string; content: TemplateContent },
  source: Source,
): Promise<{ document: FilledDocument; places: FilledPlace[] }> => {
  const filler = createFiller(source.module, source.context, source.timeZone);
  const { fill } = filler;
  const lists: FilledPlace[] = [];

  const fillBlock = async (block: TemplateContent["blocks"][number]): Promise<FilledBlock> => {
    switch (block.type) {
      case "heading":
      case "text":
        return { type: block.type, text: fill(block.text) };
      case "details":
        return { type: "details", rows: block.rows.map(({ label, text }) => ({ label, text: fill(text) })) };
      case "code":
        return { ...block, text: fill(block.text) };
      case "table":
        return { type: "table", columns: block.columns, rows: block.rows.map((row) => row.map(fill)) };
      case "line":
        return block;
      case "list": {
        const filled = await readList(block.list, source);
        const count = filled.type === "table" ? filled.rows.length : (filled as { items: string[] }).items.length;
        const name = listName(source.module, block.list);
        lists.push({ name, value: count ? `${count} ${count === 1 ? "entry" : "entries"}` : null });
        return filled;
      }
    }
  };

  const document: FilledDocument = {
    title: fill(title).replace(/\s+/g, " "),
    ...(content.header && { header: fill(content.header) }),
    blocks: await Promise.all(content.blocks.map(fillBlock)),
    ...(content.footer && { footer: fill(content.footer) }),
    ...(content.paper && { paper: content.paper }),
    ...(content.logo && { logo: content.logo }),
    // What fills it is text, never a part of the page.
    ...(content.page && {
      page: fillPlaces(content.page, (path) => escape(fill(`{{${path}}}`)).replace(/\r?\n/g, "<br>")),
    }),
  };
  return { document, places: [...filler.places(), ...lists] };
};

/** Names that would reach into the object itself instead of adding to it. */
const NOT_A_NAME = new Set(["__proto__", "constructor", "prototype"]);

export const isMappingName = (name: string) =>
  name.length <= 120 &&
  /^[A-Za-z_$][\w$-]*(\.[A-Za-z_$][\w$-]*)*$/.test(name) &&
  !name.split(".").some((part) => NOT_A_NAME.has(part));

/** Our details under the receiver's names. "employee.name" becomes `{ employee: { name } }`. */
export const fillMapping = (
  { fields }: MappingContent,
  { fill, valueOf }: Pick<Filler, "fill" | "valueOf">,
): { data: Record<string, unknown>; places: FilledPlace[] } => {
  const data: Record<string, unknown> = {};
  const places = fields.map(({ name, text, ...rules }): FilledPlace => {
    const words = fill(text);
    const value = applyRules((valueOf(text) as TheirValue | undefined) ?? (words || null), rules);
    putAt(data, name, value);
    // As a person reads it, unless the rules made something else of it.
    const isChanged = !!(rules.change || rules.values?.length || !words);
    return { name, value: (isChanged ? value?.toString() : words) || null };
  });
  return { data, places };
};

type TemplateKind = AutomationTemplate["kind"];

/** Someone's own template, or nothing when it was deleted. */
export const findTemplate = (id: string, owner: string, kind: TemplateKind) =>
  AutomationTemplate.findOne({ where: { id, created_by: owner, kind } });
