import { useCallback, useRef } from "react";

/** The control that is in use right now. For a menu entry that is the menu's button, because the entry goes away. */
const currentControl = (): HTMLElement | null => {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return null;
  const menuButtonId = active.closest("[role=menu]")?.getAttribute("aria-labelledby");
  return menuButtonId ? document.getElementById(menuButtonId) : active;
};

/**
 * For a window that opens on top of the page: puts the keyboard focus back on
 * whatever opened it. Radix does this only for windows with a trigger, and
 * most of ours are opened by a menu entry or a button elsewhere on the page.
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  const onOpenAutoFocus = useCallback(() => {
    opener.current = currentControl();
  }, []);
  const onCloseAutoFocus = useCallback((event: Event) => {
    if (!opener.current?.isConnected) return;
    event.preventDefault();
    opener.current.focus();
  }, []);
  return { onOpenAutoFocus, onCloseAutoFocus };
}
