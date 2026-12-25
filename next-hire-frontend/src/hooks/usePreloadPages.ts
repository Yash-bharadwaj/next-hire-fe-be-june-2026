import { isValidElement, useEffect, type ReactNode } from "react";
import { matchRoutes, type RouteObject } from "react-router-dom";
import type { LazyPage } from "@/lib/lazyPage";

// Pages can sit inside wrappers such as ProtectedRoute.
const preloadElement = (node: ReactNode) => {
  if (!isValidElement<{ children?: ReactNode }>(node)) return;
  (node.type as Partial<LazyPage>).preload?.();
  preloadElement(node.props.children);
};

/** Starts downloading everything a page needs, the layout around it included. */
export const preloadPage = (routes: RouteObject[], pathname: string) =>
  matchRoutes(routes, pathname)?.forEach(({ route }) => preloadElement(route.element));

/** Downloads a page as soon as the pointer or focus reaches a link to it. */
export const usePreloadPages = (routes: RouteObject[]) => {
  useEffect(() => {
    const handleIntent = (event: Event) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.origin !== window.location.origin) return;
      preloadPage(routes, link.pathname);
    };
    document.addEventListener("pointerover", handleIntent, { passive: true });
    document.addEventListener("focusin", handleIntent);
    return () => {
      document.removeEventListener("pointerover", handleIntent);
      document.removeEventListener("focusin", handleIntent);
    };
  }, [routes]);
};
