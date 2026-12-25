import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface KeepHeightProps {
  /** Names this place on the page. The same name means the same remembered height. */
  id: string;
  loading: boolean;
  className?: string;
  children: ReactNode;
}

// Heights differ between a phone and a desktop.
const getKey = (id: string) => `height:${id}:${Math.round(window.innerWidth / 100)}`;

const readHeight = (id: string) => {
  try {
    return Number(localStorage.getItem(getKey(id))) || undefined;
  } catch {
    return undefined;
  }
};

const GLIDE_MS = 220;

/** Lets what is below move to its new place instead of jumping there. */
const glide = (box: HTMLElement, from: number, to: number) => {
  if (from === to || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  box.animate(
    [
      { height: `${from}px`, overflow: "hidden" },
      { height: `${to}px`, overflow: "hidden" },
    ],
    { duration: GLIDE_MS, easing: "ease-out" },
  );
};

/**
 * Keeps what is below from jumping when loading ends: while loading, it takes
 * the height its content had on the last visit. On a first visit, or when the
 * content has changed since, it glides from one height to the other.
 */
export const KeepHeight = ({ id, loading, className, children }: KeepHeightProps) => {
  const box = useRef<HTMLDivElement>(null);

  const loadingHeight = useRef<number>();

  useLayoutEffect(() => {
    if (!box.current) return;
    const height = box.current.offsetHeight;
    if (loading) {
      loadingHeight.current = height;
      return;
    }
    if (loadingHeight.current !== undefined) glide(box.current, loadingHeight.current, height);
    loadingHeight.current = undefined;
    try {
      localStorage.setItem(getKey(id), String(height));
    } catch {
      // Storage is off or full. The page still works, it only jumps a little.
    }
  }, [id, loading]);

  const height = loading ? readHeight(id) : undefined;
  return (
    <div ref={box} className={cn("grid", height && "overflow-hidden", className)} style={{ height }}>
      {children}
    </div>
  );
};
