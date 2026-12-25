import type { TableQuery, TableSort } from "@/hooks/useServerTable";

/** How a table looks: everything a person can change about it, except the page number. */
export interface TableView {
  filters: Record<string, string[]>;
  search: string;
  hiddenColumns: string[];
  sort: TableSort | null;
  pageSize: number;
}

export interface SavedLayout extends TableView {
  id: string;
  name: string;
}

/** What is kept in the browser for one person and one table. */
export interface StoredLayouts {
  layouts: SavedLayout[];
  /** Opens every time. Without one, the last layout used opens again. */
  defaultId: string | null;
  lastId: string | null;
}

const NOTHING_SAVED: StoredLayouts = { layouts: [], defaultId: null, lastId: null };

export const PAGE_SIZES = [10, 25, 50, 100];
export const DEFAULT_PAGE_SIZE = 25;

/** Settings shows a different table under each tab and view, so those are part of the key. */
export const layoutsKey = (userId: string | undefined, pathname: string, search: string) => {
  const params = new URLSearchParams(search);
  const [tab, view] = [params.get("tab"), params.get("view")];
  return `next-hire:table-layouts:${userId ?? "guest"}:${pathname}${tab ? `?tab=${tab}` : ""}${view ? `&view=${view}` : ""}`;
};

export const readLayouts = (key: string): StoredLayouts => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    // The first version kept only the list.
    if (Array.isArray(stored)) return { ...NOTHING_SAVED, layouts: stored };
    return { ...NOTHING_SAVED, ...(stored as Partial<StoredLayouts> | null) };
  } catch {
    return NOTHING_SAVED;
  }
};

/** Returns false when the browser refused to store it (private window, storage full). */
export const writeLayouts = (key: string, stored: StoredLayouts): boolean => {
  try {
    localStorage.setItem(key, JSON.stringify(stored));
    return true;
  } catch {
    return false;
  }
};

/** The layout a table opens with, if the person has one. */
export const openingLayout = ({ layouts, defaultId, lastId }: StoredLayouts): SavedLayout | null =>
  layouts.find((layout) => layout.id === (defaultId ?? lastId)) ?? null;

/** The part of a layout that decides which rows are loaded. */
export const layoutQuery = ({ filters, search, sort, pageSize }: TableView): TableQuery => ({
  page: 1,
  pageSize: PAGE_SIZES.includes(pageSize) ? pageSize : DEFAULT_PAGE_SIZE,
  search,
  sort,
  filters,
});

/** Whether two views show the same thing, whatever order things were chosen in. */
export const sameView = (a: TableView, b: TableView): boolean => {
  const describe = ({ filters, search, hiddenColumns, sort, pageSize }: TableView) =>
    JSON.stringify([
      Object.entries(filters)
        .filter(([, values]) => values.length > 0)
        .map(([field, values]) => [field, [...values].sort()] as const)
        .sort(([x], [y]) => x.localeCompare(y)),
      search.trim(),
      [...hiddenColumns].sort(),
      sort && [sort.field, sort.direction],
      pageSize,
    ]);
  return describe(a) === describe(b);
};
