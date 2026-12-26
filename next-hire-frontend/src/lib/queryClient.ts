import { isAxiosError } from "axios";
import { QueryClient } from "@tanstack/react-query";

const FRESH_FOR_MS = 30 * 1000;

/**
 * Remembers what the server sent, so going back to a page shows it at once
 * instead of loading it again. Anything older than 30 seconds, or loaded
 * before the last change, is refreshed in the background.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: FRESH_FOR_MS,
      refetchOnWindowFocus: false,
      // Try once more when the server didn't answer, not when it said no.
      retry: (failures, error) => failures < 1 && !(isAxiosError(error) && error.response?.data?.message),
    },
  },
});
