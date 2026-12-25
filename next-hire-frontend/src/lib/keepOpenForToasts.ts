/**
 * Toasts sit outside a dialog, so using one counts as a click outside and
 * would close it, losing what was typed. This leaves the dialog open.
 */
export const keepOpenForToasts =
  <E extends Event>(onInteractOutside?: (event: E) => void) =>
  (event: E) => {
    if (event.target instanceof Element && event.target.closest("[data-sonner-toaster]")) event.preventDefault();
    onInteractOutside?.(event);
  };
