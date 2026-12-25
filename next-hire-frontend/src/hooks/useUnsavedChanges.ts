import { useEffect, useState } from "react";
import { useConfirm } from "@/hooks/use-confirm";

/**
 * Looks after a form that isn't saved yet: the browser asks before the page is
 * closed, and `leave` asks before the app goes somewhere else.
 */
export const useUnsavedChanges = (form: unknown) => {
  const confirm = useConfirm();
  const now = JSON.stringify(form);
  const [saved, setSaved] = useState(now);
  const isChanged = now !== saved;

  useEffect(() => {
    if (!isChanged) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isChanged]);

  const leave = async (go: () => void) => {
    const agreed =
      !isChanged ||
      (await confirm({
        title: "Leave without saving?",
        description: "Your changes on this page will be lost.",
        confirmText: "Leave",
        cancelText: "Keep Editing",
        variant: "destructive",
      }));
    if (agreed) go();
  };

  return { leave, markSaved: () => setSaved(now) };
};
