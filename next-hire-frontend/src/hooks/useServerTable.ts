import { getErrorMessage } from "@/lib/errors";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api";
import { MAX_PAGE_SIZE } from "@/lib/constants";
import { DEFAULT_PAGE_SIZE, layoutQuery } from "@/lib/tableLayouts";
import { useOpeningLayout } from "@/hooks/useSavedLayouts";

export interface TableSort {
  field: string;
  direction: "asc" | "desc";
}

export interface TableQuery {
  page: number;
  pageSize: number;
  search: string;
  sort: TableSort | null;
  filters: Record<string, string[]>;
}

export interface FilterOption {
  value: string;
  label: string;
}

/** What a DataGrid needs to show one page of a list that lives on the server. */
export interface ServerTable {
  query: TableQuery;
  totalItems: number;
  loading: boolean;
  setQuery: (change: Partial<TableQuery>) => void;
  loadFilterOptions: (field: string) => Promise<FilterOption[]>;
}

type ListParams = Record<string, string | number | undefined>;

interface UseServerTableOptions {
  /** A list endpoint that follows the shared list format, e.g. "/recruiter/jobs". */
  endpoint: string;
  /** Where the records are in the response, e.g. "jobs". */
  rowsKey: string;
  /** Page-level filters, such as the summary cards. Changing them returns to page 1. */
  params?: ListParams;
  enabled?: boolean;
  /** For a list that changes by itself: how many milliseconds until it is loaded again, or false. */
  refreshEvery?: number | false;
}

const SEARCH_DELAY_MS = 300;

const toListParams = (query: TableQuery, params: ListParams): ListParams => {
  const filters = Object.fromEntries(Object.entries(query.filters).filter(([, values]) => values.length > 0));
  return {
    ...params,
    page: query.page,
    limit: query.pageSize,
    search: query.search.trim() || params.search,
    sort_by: query.sort?.field,
    sort_order: query.sort ? (query.sort.direction === "asc" ? "ASC" : "DESC") : undefined,
    filters: Object.keys(filters).length > 0 ? JSON.stringify(filters) : undefined,
  };
};

const NO_ROWS: never[] = [];
const NOTHING_EXTRA = {};

type PageReply<T> = Record<string, T[]> & { pagination?: { totalItems?: number } };

const fetchPage = async <T, Extra = unknown>(
  endpoint: string,
  rowsKey: string,
  params: ListParams,
  signal?: AbortSignal,
) => {
  const { data } = await apiClient.get<PageReply<T>>(endpoint, params, undefined, signal);
  return {
    rows: data.data?.[rowsKey] ?? [],
    totalItems: Number(data.data?.pagination?.totalItems ?? 0),
    // Anything else the endpoint sends with the page, such as group totals.
    extra: (data.data ?? {}) as Partial<Extra>,
  };
};

const errorMessage = (err: unknown) => getErrorMessage(err, "Couldn't load this list");

/**
 * Paging, sorting, filtering and search done by the server, so a table can
 * reach every record instead of only the first page it happened to load.
 */
export function useServerTable<T, Extra = unknown>({
  endpoint,
  rowsKey,
  params = {},
  enabled = true,
  refreshEvery = false,
}: UseServerTableOptions) {
  const layout = useOpeningLayout();
  const [query, setQueryState] = useState<TableQuery>(() =>
    layout ? layoutQuery(layout) : { page: 1, pageSize: DEFAULT_PAGE_SIZE, search: "", sort: null, filters: {} },
  );
  const [searchTerm, setSearchTerm] = useState(query.search);
  const [refreshing, setRefreshing] = useState(false);

  const setQuery = useCallback((change: Partial<TableQuery>) => {
    // Anything other than moving between pages changes which rows match, so
    // the current page number no longer means anything.
    setQueryState((prev) => ({ ...prev, page: 1, ...change }));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(query.search), query.search ? SEARCH_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [query.search]);

  const paramsKey = JSON.stringify(params);
  const previousParamsKey = useRef(paramsKey);
  const paramsChanged = previousParamsKey.current !== paramsKey;
  useEffect(() => {
    if (previousParamsKey.current === paramsKey) return;
    previousParamsKey.current = paramsKey;
    setQueryState((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
  }, [paramsKey]);

  const listParams = toListParams({ ...query, search: searchTerm, page: paramsChanged ? 1 : query.page }, params);
  const requestKey = JSON.stringify(listParams);

  const list = useQuery({
    queryKey: ["list", endpoint, requestKey],
    queryFn: ({ signal }) => fetchPage<T, Extra>(endpoint, rowsKey, JSON.parse(requestKey), signal),
    enabled,
    refetchInterval: refreshEvery,
    // Keep the current rows on screen while the next ones load.
    placeholderData: keepPreviousData,
  });
  const { refetch } = list;
  const rows = list.data?.rows ?? (NO_ROWS as T[]);
  const totalItems = list.data?.totalItems ?? 0;
  const extra: Partial<Extra> = list.data?.extra ?? NOTHING_EXTRA;
  const loading = list.isLoading || list.isPlaceholderData || refreshing;
  const error = list.error ? errorMessage(list.error) : null;

  // The last record of the last page was deleted: step back.
  useEffect(() => {
    if (!list.data || list.isPlaceholderData) return;
    const lastPage = Math.max(1, Math.ceil(list.data.totalItems / query.pageSize));
    setQueryState((prev) => (prev.page > lastPage ? { ...prev, page: lastPage } : prev));
  }, [list.data, list.isPlaceholderData, query.pageSize]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  /** Every record that matches the current search and filters, for exports and reports. */
  const fetchAll = useCallback(async (): Promise<T[]> => {
    const base = { ...JSON.parse(requestKey), limit: MAX_PAGE_SIZE };
    const first = await fetchPage<T>(endpoint, rowsKey, { ...base, page: 1 });
    const pageCount = Math.ceil(first.totalItems / MAX_PAGE_SIZE);
    const all = [...first.rows];
    for (let page = 2; page <= pageCount; page++) {
      all.push(...(await fetchPage<T>(endpoint, rowsKey, { ...base, page })).rows);
    }
    return all;
  }, [endpoint, rowsKey, requestKey]);

  const loadFilterOptions = useCallback(
    async (field: string): Promise<FilterOption[]> => {
      const { data } = await apiClient.get<{ options: FilterOption[] }>(endpoint, {
        ...JSON.parse(paramsKey),
        facet: field,
      });
      return data.data?.options ?? [];
    },
    [endpoint, paramsKey],
  );

  const server: ServerTable = useMemo(
    () => ({ query, totalItems, loading, setQuery, loadFilterOptions }),
    [query, totalItems, loading, setQuery, loadFilterOptions],
  );

  const isFiltered = Boolean(query.search.trim()) || Object.values(query.filters).some((values) => values.length > 0);

  return { rows, totalItems, extra, loading, error, refresh, fetchAll, isFiltered, server };
}
