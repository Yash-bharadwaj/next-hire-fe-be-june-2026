import { useState } from "react";

export type RowHeight = "comfortable" | "compact";

const KEY = "next-hire:table-row-height";

/** How tall table rows are. One choice for every table, kept in this browser. */
export function useRowHeight() {
  const [rowHeight, setRowHeight] = useState<RowHeight>(() => {
    try {
      return localStorage.getItem(KEY) === "compact" ? "compact" : "comfortable";
    } catch {
      return "comfortable";
    }
  });

  const change = (next: RowHeight) => {
    setRowHeight(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Storage is blocked: the choice lasts until the page is left.
    }
  };

  return [rowHeight, change] as const;
}
