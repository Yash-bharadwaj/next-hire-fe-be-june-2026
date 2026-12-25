import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { cn } from "@/lib/utils";

export type LinkState = "good" | "empty" | "wrong";

export interface Link {
  from: string;
  to: string;
  state: LinkState;
}

const COLOURS: Record<LinkState, string> = {
  good: "stroke-primary",
  empty: "stroke-amber-500",
  wrong: "stroke-red-500",
};

interface Line extends Link {
  path: string;
  /** Its field is scrolled out of the list, so it only points there. */
  isAway: boolean;
}

/** Where a line starts and ends. The parts of the page carry these, so that a line can find them. */
export const SOURCE_POINT = "data-link-from";
export const TARGET_POINT = "data-link-to";

const pointsIn = (area: HTMLElement, attribute: string) =>
  new Map([...area.querySelectorAll(`[${attribute}]`)].map((point) => [point.getAttribute(attribute)!, point]));

const limit = (value: number, least: number, most: number) => Math.min(Math.max(value, least), most);

interface LinkLinesProps {
  /** What the lines are drawn over. */
  area: RefObject<HTMLElement>;
  /** The list of sources, which scrolls by itself. */
  list: RefObject<HTMLElement>;
  links: Link[];
  /** The field that is pointed at or chosen. Its lines stand out. */
  active?: string;
}

/** The lines between two lists, from each source to where it goes. Says nothing that the lists don't say themselves. */
export const LinkLines = ({ area, list, links, active }: LinkLinesProps) => {
  const [lines, setLines] = useState<Line[]>([]);

  const draw = useCallback(() => {
    if (!area.current || !list.current) return;
    const origin = area.current.getBoundingClientRect();
    const view = list.current.getBoundingClientRect();
    const sources = pointsIn(area.current, SOURCE_POINT);
    const targets = pointsIn(area.current, TARGET_POINT);
    const next = links.flatMap((link): Line[] => {
      const source = sources.get(link.from)?.getBoundingClientRect();
      const target = targets.get(link.to)?.getBoundingClientRect();
      if (!source?.width || !target?.width) return [];
      const middle = source.top + source.height / 2;
      const seen = limit(middle, view.top + 4, view.bottom - 4);
      const [x1, y1] = [source.right - origin.left, seen - origin.top];
      const [x2, y2] = [target.left - origin.left, target.top + target.height / 2 - origin.top];
      const bend = Math.max((x2 - x1) / 2, 24);
      const path = `M${[x1, y1]} C${[x1 + bend, y1]} ${[x2 - bend, y2]} ${[x2, y2]}`;
      return [{ ...link, path, isAway: seen !== middle }];
    });
    setLines((known) => (JSON.stringify(known) === JSON.stringify(next) ? known : next));
  }, [area, list, links]);

  // After every change of the page, because any row can have become higher.
  useLayoutEffect(draw);

  useEffect(() => {
    let frame = 0;
    const redraw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };
    const sizes = new ResizeObserver(redraw);
    if (area.current) sizes.observe(area.current);
    // Scrolling doesn't bubble, but it can be caught on its way down.
    window.addEventListener("scroll", redraw, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      window.removeEventListener("scroll", redraw, { capture: true });
    };
  }, [draw, area]);

  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 hidden size-full overflow-visible lg:block">
      {lines.map(({ from, to, state, path, isAway }) => {
        const isActive = active === from || active === to;
        return (
          <path
            key={`${from} ${to}`}
            d={path}
            fill="none"
            strokeWidth={isActive ? 2.5 : 1.5}
            strokeDasharray={isAway ? "3 4" : undefined}
            className={cn("transition-opacity", COLOURS[state], !isActive && (active ? "opacity-15" : "opacity-50"))}
          />
        );
      })}
    </svg>
  );
};
