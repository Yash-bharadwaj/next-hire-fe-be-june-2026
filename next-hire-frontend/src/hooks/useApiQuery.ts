import { getErrorMessage, getErrorStatus } from "@/lib/errors";
import { useCallback, useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

interface UseApiQueryOptions<T> {
  /** Identifies the data, e.g. ["job", jobId]. */
  key: readonly unknown[];
  load: () => Promise<T>;
  enabled?: boolean;
  /** Shown when the server gives no reason, e.g. "Couldn't fetch job". */
  failureMessage: string;
  /** The page itself shows that this is missing, so a message on top would only say it twice. */
  missingShownByPage?: boolean;
  /** For something that changes by itself: how many milliseconds until it is loaded again, or false. */
  refreshEvery?: (data: T | undefined) => number | false;
  /** For what a form starts with: always the newest, never what was seen before. */
  forgets?: boolean;
  /** For a page with filters: what was there before stays until the new choice is loaded. */
  staysWhileLoading?: boolean;
  /** For what people may have made in another tab: loaded again when they come back to this one. */
  refreshOnReturn?: boolean;
}

/** Loads one thing from the server, remembers it, and reports a failure once. */
export function useApiQuery<T>({
  key,
  load,
  enabled = true,
  failureMessage,
  missingShownByPage = false,
  refreshEvery,
  forgets = false,
  refreshOnReturn = false,
  staysWhileLoading = false,
}: UseApiQueryOptions<T>) {
  const query = useQuery<T>({
    queryKey: key,
    queryFn: load,
    enabled,
    ...(forgets && { gcTime: 0, staleTime: 0, refetchOnWindowFocus: false }),
    ...(staysWhileLoading && { placeholderData: keepPreviousData }),
    ...(refreshOnReturn && { refetchOnWindowFocus: "always" as const }),
    refetchInterval: refreshEvery && ((running) => refreshEvery(running.state.data)),
  });
  const { refetch } = query;
  const error = query.error ? getErrorMessage(query.error, failureMessage) : null;

  const errorStatus = getErrorStatus(query.error);
  // The page of a record that isn't theirs, or isn't there, says so itself (see RecordError).
  const missing = query.isError && query.data === undefined;
  const isShownByPage = errorStatus === 403 || errorStatus === 404 || (missingShownByPage && missing);

  useEffect(() => {
    if (error && !isShownByPage) toast.error(error, { id: error });
  }, [error, isShownByPage, query.errorUpdatedAt]);

  const refresh = useCallback(async () => {
    await refetch();
  }, [refetch]);

  return {
    data: query.data ?? null,
    /** Only true while there is nothing to show yet. */
    loading: query.isLoading,
    refreshing: query.isFetching,
    error,
    /** It couldn't be loaded, and there is nothing from before to show. */
    missing,
    errorStatus,
    refresh,
  };
}
