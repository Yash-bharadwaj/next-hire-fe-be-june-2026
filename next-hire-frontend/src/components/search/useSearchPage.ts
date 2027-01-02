import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { SearchFilters, SearchRequest } from "@/components/search/searchFilters";
import type { SearchSection } from "@/components/search/SearchPanel";
import { useApiQuery } from "@/hooks/useApiQuery";

interface UseSearchPageOptions<F, R> {
  /** Identifies this search, e.g. "candidate-search". */
  key: string;
  noFilters: F;
  load: (request: SearchRequest<F>) => Promise<R>;
  failureMessage: string;
  /** A search that comes with the address of the page. Wins until another one runs. */
  given?: SearchRequest<F> | null;
}

export interface SavedSearch<F> {
  filters: F;
  chosen: SearchRequest<F> | null;
  openSections: SearchSection[];
}

/**
 * What is filled in on a search page, which search ran, and its results.
 * It is kept with the page in the browser's history, so going back from a
 * result shows the same list, while opening the page from the menu starts afresh.
 */
export const useSearchPage = <F extends SearchFilters, R>({
  key,
  noFilters,
  load,
  failureMessage,
  given = null,
}: UseSearchPageOptions<F, R>) => {
  const navigate = useNavigate();
  const { search, state } = useLocation();
  const [saved] = useState(() => (state as { savedSearch?: SavedSearch<F> } | null)?.savedSearch);
  const [openSections, setOpenSections] = useState<SearchSection[]>(saved?.openSections ?? ["ai"]);
  const [filters, setFilters] = useState(saved?.filters ?? noFilters);
  const [chosen, setChosen] = useState<SearchRequest<F> | null>(saved?.chosen ?? null);
  const request = given ?? chosen;

  const { data, refreshing, error, refresh } = useApiQuery({
    key: [key, request],
    load: () => load(request!),
    enabled: request !== null,
    failureMessage,
  });

  const choose = (next: SearchRequest<F> | null) => {
    setChosen(next);
    const savedSearch: SavedSearch<F> = {
      filters: next?.kind === "filters" ? next.filters : next ? filters : noFilters,
      chosen: next,
      openSections,
    };
    navigate({ search }, { replace: true, state: { savedSearch } });
  };

  const run = (next: SearchRequest<F>) => {
    // Searching for the same thing again asks the server again.
    if (JSON.stringify(next) === JSON.stringify(request)) refresh();
    else choose(next);
  };

  return {
    openSections,
    setOpenSections,
    openFilters: () => setOpenSections((open) => (open.includes("filters") ? open : [...open, "filters"])),
    filters,
    setFilters,
    request,
    results: data,
    searching: refreshing,
    error,
    retry: refresh,
    searchFilters: (wanted: F) => run({ kind: "filters", filters: wanted, page: 1 }),
    searchAi: (prompt: string) => run({ kind: "ai", prompt }),
    goToPage: (page: number) => {
      if (request?.kind === "filters") run({ ...request, page });
    },
    clear: () => {
      setFilters(noFilters);
      choose(null);
    },
  };
};
