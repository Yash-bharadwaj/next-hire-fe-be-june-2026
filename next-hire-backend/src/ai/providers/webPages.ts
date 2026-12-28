import type { WebPage } from "../types";
import type { ReadRefusal } from "./request";

/** How often a model may search the web for one question, at the providers that let us say so. */
export const MOST_SEARCHES = 4;

/** "reuters.com" for a page of theirs, or nothing for what isn't a page on the web. */
const siteOf = (url: string): string | undefined => {
  const address = URL.canParse(url) ? new URL(url) : undefined;
  return address && /^https?:$/.test(address.protocol) ? address.hostname.replace(/^www\./, "") : undefined;
};

/** Keeps the pages that a model read, each once, and gives back the number that stands for one. */
export const createPages = () => {
  const pages: WebPage[] = [];
  return {
    pages,
    /** `site` only where the address doesn't tell. */
    numberOf: (url: string, title: string, known = ""): string => {
      const address = siteOf(url);
      if (!address) return "";
      const site = known || address;
      let index = pages.findIndex((page) => page.url === url);
      if (index < 0) index = pages.push({ url, title: title.trim() || site, site }) - 1;
      return `[${index + 1}]`;
    },
  };
};

/** The same refusals, and those that mean that this key or model can't search the web at all. */
export const readingSearch =
  (read: ReadRefusal, meansNoSearch: (error: Record<string, unknown>, status: number) => boolean): ReadRefusal =>
  (error, status) => {
    const known = read(error, status);
    return !known.problem && meansNoSearch(error, status) ? { ...known, problem: "no_search" } : known;
  };
