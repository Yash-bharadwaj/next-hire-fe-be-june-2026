import { useEffect } from "react";

/** A new part of a page starts at its top, not where the last one was scrolled to. */
export const useScrollToTop = (part: unknown) => {
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [part]);
};
