import { col, fn, Includeable, Model, ModelStatic, Op, Order, Utils, WhereOptions } from "sequelize";
import { createError } from "../middleware/errorHandler";
import type { Conditions } from "../types/records";
import { likeOp } from "./searchOperators";

// One contract for every table/list endpoint:
//   ?page=1&limit=25&sort_by=title&sort_order=ASC&search=react
//   &filters={"status":["active","paused"]}
//   &facet=status      -> returns the distinct values of that field instead of rows
// Each endpoint declares which fields it supports; anything else is a 400
// rather than being silently ignored or reaching the database.
export interface ListField {
  /** Column on the model, or "association.column" for a joined belongs-to. */
  path: string;
  /** What to sort by, when different from `path` (e.g. first then last name). */
  sort?: (string | Utils.Literal)[];
  /** false when a list of distinct values makes no sense (free text, dates, amounts). */
  filterable?: boolean;
  /** Turns stored values (e.g. user ids) into readable filter labels. */
  labels?: (values: string[]) => Promise<Map<string, string>>;
  /** For a value that is worked out instead of stored: what can be chosen, and the records that have one of them. */
  workedOut?: { options: { value: string; label: string }[]; where: (values: string[]) => Conditions };
}

export type ListFields = Record<string, ListField>;

const MAX_LIMIT = 100;
const MAX_FACET_VALUES = 200;

const whereKey = (path: string) => (path.includes(".") ? `$${path}$` : path);
const orderCol = (path: string) => (path.includes(".") ? col(path) : path);

const toPositiveInt = (value: unknown, fallback: number) => {
  const parsed = parseInt(String(value ?? ""), 10);
  return parsed > 0 ? parsed : fallback;
};

const parseFilters = (raw: unknown): Record<string, string[]> => {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(String(raw));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    return Object.fromEntries(
      Object.entries(parsed).map(([field, values]) => {
        if (!Array.isArray(values)) throw new Error();
        return [field, values.map(String)];
      }),
    );
  } catch {
    throw createError("filters must be a JSON object of arrays", 400);
  }
};

const MAX_SEARCH_WORDS = 8;

/**
 * Case-insensitive search: every word must appear in at least one of the given
 * columns, so "Asha Rao" finds someone stored as first name + last name.
 */
export const searchAny = (term: unknown, paths: string[]) => ({
  [Op.and]: String(term)
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, MAX_SEARCH_WORDS)
    .map((word) => ({
      [Op.or]: paths.map((path) => ({ [whereKey(path)]: { [likeOp]: `%${word}%` } })),
    })),
});

/** The same for records with a number: "42", "#42" and "Event 42" find that one too. */
export const searchNumbered = (term: unknown, numberPath: string, paths: string[]) => {
  const number = /^(?:#|(?:event|output) )?(\d{1,9})$/i.exec(String(term).trim())?.[1];
  return number ? { [Op.or]: [{ [numberPath]: Number(number) }, searchAny(number, paths)] } : searchAny(term, paths);
};

/** Page and size of a list request, always whole, positive and within the limit. */
export const parsePaging = (query: Record<string, unknown>, defaultLimit = 20) => {
  const page = toPositiveInt(query.page, 1);
  const limit = Math.min(toPositiveInt(query.limit, defaultLimit), MAX_LIMIT);
  return { page, limit, offset: (page - 1) * limit };
};

export const parseListQuery = (
  query: Record<string, unknown>,
  options: { fields?: ListFields; defaultSort?: string; defaultLimit?: number } = {},
) => {
  const { fields = {}, defaultSort = "created_at", defaultLimit = 20 } = options;
  const { page, limit, offset } = parsePaging(query, defaultLimit);
  const direction = String(query.sort_order).toUpperCase() === "ASC" ? "ASC" : "DESC";

  let sortPaths: (string | Utils.Literal)[] = [defaultSort];
  if (query.sort_by && query.sort_by !== defaultSort) {
    const name = String(query.sort_by);
    const field = Object.prototype.hasOwnProperty.call(fields, name) ? fields[name] : undefined;
    if (!field) throw createError(`Cannot sort by ${name}`, 400);
    sortPaths = field.sort ?? [field.path];
  }

  const filterConditions = Object.entries(parseFilters(query.filters))
    .filter(([, values]) => values.length > 0)
    .map(([name, values]) => {
      const field = Object.prototype.hasOwnProperty.call(fields, name) ? fields[name] : undefined;
      if (!field || field.filterable === false) throw createError(`Cannot filter by ${name}`, 400);
      return field.workedOut?.where(values) ?? { [whereKey(field.path)]: { [Op.in]: values } };
    });

  return {
    page,
    limit,
    offset,
    // id breaks ties, so a row can't repeat or go missing between pages.
    order: [
      ...sortPaths.map((path) => [typeof path === "string" ? orderCol(path) : path, `${direction} NULLS LAST`]),
      ["id", "ASC"],
    ] as Order,
    filterConditions,
  };
};

export const buildPagination = (totalItems: number, page: number, limit: number) => {
  const totalPages = Math.ceil(totalItems / limit);
  return {
    currentPage: page,
    totalPages,
    totalItems,
    itemsPerPage: limit,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
};

/** Distinct values of one field within `where`, for a column's filter menu. */
export const getFacetOptions = async (
  model: ModelStatic<Model>,
  fields: ListFields,
  facet: string,
  where: WhereOptions,
  include: Includeable[] = [],
): Promise<{ value: string; label: string }[]> => {
  const field = Object.prototype.hasOwnProperty.call(fields, facet) ? fields[facet] : undefined;
  if (!field || field.filterable === false) throw createError(`Cannot filter by ${facet}`, 400);

  if (field.workedOut) return field.workedOut.options;

  const source = field.path.includes(".") ? field.path : `${model.name}.${field.path}`;
  const rows = (await model.findAll({
    where,
    include,
    attributes: [[fn("DISTINCT", col(source)), "value"]],
    order: [[col(source), "ASC"]],
    limit: MAX_FACET_VALUES,
    subQuery: false,
    raw: true,
  })) as unknown as { value: unknown }[];

  const values = rows
    .map((row) => row.value)
    .filter((value) => value !== null && value !== "")
    .map(String);
  const labels = field.labels ? await field.labels(values) : undefined;
  return values.map((value) => ({ value, label: labels?.get(value) ?? value }));
};
