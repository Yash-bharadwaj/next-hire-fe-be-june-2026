import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useConfirm } from "@/hooks/use-confirm";

/** The page of this app that a plain click on a link would open. Nothing for a new tab, a file or another site. */
const pageOfClick = (event: MouseEvent): string | undefined => {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return undefined;
  const isElsewhere = (link.target && link.target !== "_self") || link.hasAttribute("download");
  if (isElsewhere || !link.href || link.origin !== window.location.origin) return undefined;
  return link.pathname + link.search + link.hash;
};

/**
 * Looks after a form that isn't saved yet: the browser asks before the page is
 * closed, and the app asks before a link leads somewhere else. Buttons that
 * leave the page do so through `leave`.
 */
export const useUnsavedChanges = (form: unknown) => {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const now = JSON.stringify(form);
  const [saved, setSaved] = useState(now);
  const isChanged = now !== saved;

  useEffect(() => {
    if (!isChanged) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isChanged]);

  const leave = useCallback(
    async (go: () => void) => {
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
    },
    [confirm, isChanged],
  );

  useEffect(() => {
    if (!isChanged) return;
    const askFirst = (event: MouseEvent) => {
      const page = pageOfClick(event);
      if (!page) return;
      event.preventDefault();
      event.stopPropagation();
      void leave(() => navigate(page));
    };
    // Before the link itself hears of the click.
    document.addEventListener("click", askFirst, true);
    return () => document.removeEventListener("click", askFirst, true);
  }, [isChanged, leave, navigate]);

  return { leave, markSaved: () => setSaved(now) };
};
