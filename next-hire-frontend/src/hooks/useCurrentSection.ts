import { useEffect, useState } from "react";

/** Which of the sections on a page is being read, for the menu beside it. */
export const useCurrentSection = (ids: string[], isShown: boolean): string | undefined => {
  const [current, setCurrent] = useState<string>();
  useEffect(() => {
    if (!isShown) return setCurrent(undefined);
    const inView = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) inView.add(target.id);
          else inView.delete(target.id);
        }
        const first = ids.find((id) => inView.has(id));
        if (first) setCurrent(first);
      },
      // The upper part of the window, below the bar at the top.
      { rootMargin: "-100px 0px -60% 0px" },
    );
    for (const id of ids) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [ids, isShown]);
  return current;
};
