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
 * While something isn't saved yet, the browser asks before the page is closed,
 * and the app asks before a link leads somewhere else. Buttons that leave the
 * page do so through the function this returns.
 */
export const useAskBeforeLeaving = (isChanged: boolean) => {
  const confirm = useConfirm();
  const navigate = useNavigate();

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

  return leave;
};

/** Looks after a form that isn't saved yet, compared with how it was when it opened. */
export const useUnsavedChanges = (form: unknown) => {
  const now = JSON.stringify(form);
  const [saved, setSaved] = useState(now);
  const leave = useAskBeforeLeaving(now !== saved);
  return { leave, markSaved: () => setSaved(now) };
};
