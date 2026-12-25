import { getErrorMessage } from "@/lib/errors";
import { useCallback, useState } from "react";
import { toast } from "sonner";

interface ActionMessages<T> {
  /** Left out where the page itself shows the result. */
  success?: string | ((result: T) => string);
  /** Shown when the server gives no reason. */
  failure: string;
}

/**
 * Saves, sends or deletes something, and tells the person how it went.
 * `run` gives back the result, or null when it failed. What a person may
 * change is decided by the server, so roles are not checked again here.
 */
export function useAction() {
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async <T>(work: () => Promise<T>, { success, failure }: ActionMessages<T>): Promise<T | null> => {
      setBusy(true);
      try {
        const result = await work();
        if (success) toast.success(typeof success === "string" ? success : success(result));
        return result;
      } catch (err) {
        toast.error(getErrorMessage(err, failure));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  /** The same for deleting and the like, where there is nothing to give back: true when it worked. */
  const runAndConfirm = useCallback(
    async (work: () => Promise<unknown>, messages: ActionMessages<true>) =>
      (await run(async () => {
        await work();
        return true as const;
      }, messages)) !== null,
    [run],
  );

  return { busy, run, runAndConfirm };
}
