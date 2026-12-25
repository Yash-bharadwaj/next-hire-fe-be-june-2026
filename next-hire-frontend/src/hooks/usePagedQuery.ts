import { getErrorMessage } from "@/lib/errors";
import { useCallback, useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { DEFAULT_PAGE_SIZE } from "@/lib/constants";

export interface PageInfo {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

const FIRST_PAGE: PageInfo = {
  currentPage: 1,
  totalPages: 1,
  totalItems: 0,
  itemsPerPage: DEFAULT_PAGE_SIZE,
  hasNextPage: false,
  hasPrevPage: false,
};

interface UsePagedQueryOptions<Filters, Data> {
  key: readonly unknown[];
  /** Null means there is nothing to load yet. */
  filters: Filters | null;
  load: (filters: Filters) => Promise<{ data: Data & { pagination?: PageInfo } }>;
  failureMessage: string;
}

/** One page of a list. The current page stays visible while the next one loads. */
export function usePagedQuery<Filters, Data>({
  key,
  filters,
  load,
  failureMessage,
}: UsePagedQueryOptions<Filters, Data>) {
  const query = useQuery({
    queryKey: [...key, filters],
    queryFn: async () => (await load(filters!)).data,
    enabled: filters !== null,
    placeholderData: keepPreviousData,
  });
  const { refetch } = query;
  const error = query.error ? getErrorMessage(query.error, failureMessage) : null;

  useEffect(() => {
    if (error) toast.error(error);
  }, [error, query.errorUpdatedAt]);

  const refresh = useCallback(async () => {
    await refetch();
  }, [refetch]);

  return {
    data: query.data,
    pagination: query.data?.pagination ?? FIRST_PAGE,
    loading: query.isLoading || query.isPlaceholderData,
    error,
    refresh,
  };
}
