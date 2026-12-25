const HOME = "/dashboard";

/** The sign-in page, which afterwards opens this page. */
export const signInUrl = (page: string) => `/auth/login?next=${encodeURIComponent(page)}`;

/**
 * The page to open after signing in: the one that was asked for, or Home. Only
 * pages of this app count, so that a link can't send people to another site.
 */
export const pageAfterSignIn = (search: string): string => {
  const asked = new URLSearchParams(search).get("next");
  if (!asked?.startsWith("/")) return HOME;
  try {
    // Reads the address as the browser would: "//site" and "/\site" are other sites.
    const { origin, pathname, search: query, hash } = new URL(asked, window.location.origin);
    const isPage = origin === window.location.origin && pathname !== "/" && !/^\/(\/|auth(\/|$))/.test(pathname);
    return isPage ? pathname + query + hash : HOME;
  } catch {
    return HOME;
  }
};
