import * as React from "react";
import { cn } from "@/lib/utils";

const GAP = 12;

/**
 * The inside of every pop-up. Its heading and its buttons stay where they are
 * while everything between them scrolls, so that nobody loses track of what
 * they are filling in. A line shows where something is hidden behind them.
 * What holds it needs a height in whole pixels, so none in percent: otherwise
 * a thin line of the content shines through at its edges.
 */
export const PopUpBody = ({ className, children }: { className?: string; children: React.ReactNode }) => {
  const scroller = React.useRef<HTMLDivElement>(null);
  const content = React.useRef<HTMLDivElement>(null);

  const mark = React.useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    const { scrollTop, scrollHeight, clientHeight } = element;
    element.toggleAttribute("data-more-above", scrollTop > 1);
    element.toggleAttribute("data-more-below", scrollHeight - scrollTop - clientHeight > 1);
    // What gets the focus or is scrolled to must not end up behind the heading or the buttons.
    const heightOf = (part: string) => element.querySelector<HTMLElement>(part)?.offsetHeight ?? 0;
    element.style.scrollPaddingTop = `${heightOf("[data-pop-up-heading]") + GAP}px`;
    element.style.scrollPaddingBottom = `${heightOf("[data-pop-up-buttons]") + GAP}px`;
  }, []);

  React.useEffect(() => {
    // What is inside grows and shrinks, such as when an answer arrives.
    const sizes = new ResizeObserver(mark);
    if (scroller.current) sizes.observe(scroller.current);
    if (content.current) sizes.observe(content.current);
    return () => sizes.disconnect();
  }, [mark]);

  return (
    <div ref={scroller} onScroll={mark} className="group/pop-up min-h-0 overflow-y-auto overscroll-contain">
      <div
        ref={content}
        className={cn(
          "flex flex-col gap-4 p-6 has-[[data-pop-up-buttons]]:pb-0 has-[[data-pop-up-heading]]:pt-0",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
};

type Part = React.HTMLAttributes<HTMLDivElement>;

/**
 * The heading of a pop-up. The space at its right is for the button that closes it.
 */
export const PopUpHeading = ({ className, ...props }: Part) => (
  <div
    data-pop-up-heading=""
    className={cn(
      "sticky top-0 z-20 -mx-6 -mb-3 flex flex-col space-y-1.5 border-b border-transparent bg-background pb-3 pl-6 pr-12 pt-6 text-left group-data-[more-above]/pop-up:border-border",
      className,
    )}
    {...props}
  />
);

/**
 * The buttons at the end of a pop-up. On a phone they are below each other and
 * would cover too much, so there they stay at the end. What holds them must not
 * be a grid: they would only stay in place within their own row.
 */
export const PopUpButtons = ({ className, ...props }: Part) => (
  <div
    data-pop-up-buttons=""
    className={cn(
      "-mx-6 -mt-3 flex flex-col-reverse gap-2 border-t border-transparent bg-background px-6 pb-6 pt-3 sm:sticky sm:bottom-0 sm:z-20 sm:flex-row sm:justify-end sm:group-data-[more-below]/pop-up:border-border",
      className,
    )}
    {...props}
  />
);
