/**
 * Normalize a candidate-supplied URL (e.g. "linkedin.com/in/foo") into a full
 * https:// URL. Returns undefined if the value isn't a plausible URL, so
 * callers never persist a fabricated/garbage link.
 */
export function normalizeUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  let trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  try {
    const url = new URL(trimmed);
    if (!url.hostname.includes(".")) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}
