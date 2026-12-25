import { toast } from "sonner";

/** The answer to a save on a sample page: what would have happened, and that it wasn't saved. */
export const sampleToast = (action: string) =>
  toast.info(action, { description: "Only on this screen. This page isn't connected yet, so nothing was saved." });
