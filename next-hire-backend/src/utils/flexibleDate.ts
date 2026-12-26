const PRESENT_KEYWORDS = new Set([
  "present",
  "current",
  "currently",
  "ongoing",
  "now",
  "till date",
  "to date",
  "n/a",
  "na",
  "tbd",
]);

const MONTH_NAMES: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

/**
 * Parse resume date strings ("2020-05", "May 2020", "2020", "05/2020", ...)
 * into a Date. Returns undefined for "Present"/empty/unrecognized formats so
 * callers never fabricate a date.
 */
export function parseFlexibleDate(value?: string | null): Date | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || PRESENT_KEYWORDS.has(trimmed.toLowerCase())) return undefined;

  // Dates are constructed via Date.UTC at midnight so the calendar date is
  // preserved regardless of the server's local timezone (matches how
  // ISO date-only strings, e.g. from manual-entry date pickers, are parsed).
  let match = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (match) {
    const [, y, m, d] = match;
    return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  }

  match = trimmed.match(/^(\d{4})[-/](\d{1,2})$/);
  if (match) {
    const [, y, m] = match;
    return new Date(Date.UTC(Number(y), Number(m) - 1, 1));
  }

  match = trimmed.match(/^(\d{1,2})[-/](\d{4})$/);
  if (match) {
    const [, m, y] = match;
    return new Date(Date.UTC(Number(y), Number(m) - 1, 1));
  }

  match = trimmed.match(/^([A-Za-z]+)\.?\s+(\d{4})$/);
  if (match) {
    const monthIndex = MONTH_NAMES[match[1].toLowerCase()];
    if (monthIndex !== undefined) {
      return new Date(Date.UTC(Number(match[2]), monthIndex, 1));
    }
  }

  match = trimmed.match(/^(\d{4})$/);
  if (match) {
    return new Date(Date.UTC(Number(match[1]), 0, 1));
  }

  return undefined;
}

interface WrittenPeriod {
  start_date?: string | null;
  end_date?: string | null;
}

/** From when to when. "Mar 2023 - 2023" has no exact end, so an end that would lie before the start is left out. */
export const parsePeriod = ({ start_date, end_date }: WrittenPeriod, isCurrent: boolean) => {
  const start = parseFlexibleDate(start_date);
  const end = isCurrent ? undefined : parseFlexibleDate(end_date);
  return { start_date: start, end_date: start && end && end < start ? undefined : end };
};
