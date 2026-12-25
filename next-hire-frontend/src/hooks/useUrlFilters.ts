import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * A page's filters, kept in its address. They survive a refresh and the back
 * button, and a copied link opens the same view. A filter that is at its
 * default stays out of the address.
 *
 * `defaults` must be defined outside the component.
 */
export function useUrlFilters<T extends Record<string, string>>(defaults: T) {
  const [params, setParams] = useSearchParams();

  // Compared by content: other parts of the address, such as the tab, may change.
  const contentKey = JSON.stringify(Object.keys(defaults).map((key) => params.get(key) ?? defaults[key]));
  const values = useMemo(
    () => Object.fromEntries(Object.keys(defaults).map((key, i) => [key, JSON.parse(contentKey)[i]])) as T,
    [defaults, contentKey],
  );

  const setFilters = useCallback(
    (changes: Partial<T>) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(changes)) {
            if (!value || value === defaults[key]) next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      ),
    [defaults, setParams],
  );

  const clearFilters = useCallback(() => setFilters(defaults), [defaults, setFilters]);
  const isFiltered = Object.keys(defaults).some((key) => values[key] !== defaults[key]);

  return { filters: values, setFilters, clearFilters, isFiltered };
}
