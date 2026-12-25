import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { TOOLTIP_DELAY_MS, tooltipClasses } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const SHORTENED = ".truncate, .text-ellipsis, [class*='line-clamp-']";
const MAX_LENGTH = 400;

const isCut = (element: Element) =>
  element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight + 2;

const findCutText = (target: EventTarget | null): Element | null => {
  if (!(target instanceof Element)) return null;
  const candidates = [target.closest(SHORTENED), ...target.querySelectorAll(`:scope > ${SHORTENED}`)];
  return candidates.find((element) => element && isCut(element)) ?? null;
};

/**
 * Shows the whole text of anything that doesn't fit its space, on hover and on
 * keyboard focus. It covers every shortened text in the app, so pages only
 * need the `truncate` or `line-clamp` class.
 */
export const CutTextTooltip = () => {
  const [tip, setTip] = useState<{ text: string; left: number; top: number; above: boolean } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: Element | null = null;

    const hide = () => {
      clearTimeout(timer);
      current = null;
      setTip(null);
    };
    const show = (event: Event) => {
      const element = findCutText(event.target);
      if (element === current) return;
      hide();
      if (!element) return;
      current = element;
      timer = setTimeout(() => {
        const text = element.textContent?.trim() ?? "";
        const box = element.getBoundingClientRect();
        if (!text || !element.isConnected) return;
        const above = box.bottom > window.innerHeight - 120;
        setTip({
          text: text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH)}…` : text,
          left: Math.max(8, Math.min(box.left, window.innerWidth - 336)),
          top: above ? box.top - 4 : box.bottom + 4,
          above,
        });
      }, TOOLTIP_DELAY_MS);
    };
    const showOnHover = (event: PointerEvent) => event.pointerType === "mouse" && show(event);

    document.addEventListener("pointerover", showOnHover);
    document.addEventListener("focusin", show);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", hide);
    document.addEventListener("scroll", hide, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerover", showOnHover);
      document.removeEventListener("focusin", show);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", hide);
      document.removeEventListener("scroll", hide, true);
    };
  }, []);

  if (!tip) return null;
  return createPortal(
    <div
      role="tooltip"
      style={{ left: tip.left, top: tip.top }}
      className={cn(tooltipClasses, "pointer-events-none fixed", tip.above && "-translate-y-full")}
    >
      {tip.text}
    </div>,
    document.body,
  );
};
