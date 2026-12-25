import { lazy, type ComponentType, type LazyExoticComponent } from "react";

type PageModule = { default: ComponentType };

export type LazyPage = LazyExoticComponent<ComponentType> & {
  /** Downloads the page's code ahead of time, so opening it is instant. */
  preload: () => void;
};

const RELOADED_AT_KEY = "page-code-reloaded-at";
const RELOAD_AGAIN_AFTER_MS = 30_000;

// After a new version is deployed, a tab that was already open still asks for
// the old files, which are gone. Reloading once picks up the new version. If
// that just happened and it still fails, the error is shown instead.
const reloadForNewVersion = (error: unknown): Promise<PageModule> => {
  const reloadedAt = Number(sessionStorage.getItem(RELOADED_AT_KEY) || 0);
  if (!navigator.onLine || Date.now() - reloadedAt < RELOAD_AGAIN_AFTER_MS) throw error;
  sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
  window.location.reload();
  return new Promise(() => {}); // Keep the placeholder up until the reload happens.
};

/** A page whose code is downloaded the first time it is opened. */
export const lazyPage = (load: () => Promise<PageModule>): LazyPage =>
  Object.assign(
    lazy(() => load().catch(reloadForNewVersion)),
    { preload: () => void load().catch(() => {}) },
  );
