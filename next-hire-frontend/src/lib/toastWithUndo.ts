import { toast } from "sonner";

/** The button for such a message, and more time to reach it. */
export const undoButton = (undo: () => unknown) => ({
  duration: 8000,
  action: { label: "Undo", onClick: () => void undo() },
});

/** Says that something was done, with a button to take it back. Only for changes that can be fully restored. */
export const toastWithUndo = (message: string, undo: () => unknown) => toast.success(message, undoButton(undo));
