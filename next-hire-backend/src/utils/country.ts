/** Where a job is when nobody says. Countries are stored by name, the way the forms list them. */
export const DEFAULT_COUNTRY = "United States";

const STANDARD = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });

/** Where the forms list a country by another name than the usual one. */
const IN_FORMS: Record<string, string> = {
  BA: "Bosnia and Herzegovina",
  CZ: "Czech Republic",
  HK: "Hong Kong S.A.R.",
  MK: "Macedonia",
  MO: "Macau S.A.R.",
  TR: "Turkey",
  TT: "Trinidad And Tobago",
};

/** The country with these two letters: "DE" is "Germany". */
export const countryOf = (code: string): string | undefined => {
  const letters = code.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(letters) ? (IN_FORMS[letters] ?? STANDARD.of(letters)) : undefined;
};
