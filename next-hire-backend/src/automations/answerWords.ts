import { valueAt } from "../utils/putAt";

/** Where systems say what is wrong, the most exact place first. */
const PLACES = [
  "errors.0.message",
  "errors.0.detail",
  "error.message",
  "message",
  "error_description",
  "detail",
  "title",
  "error",
];
const LONGEST = 300;

/** What a system says about a refusal in its own words, if it says anything that people can read. */
export const wordsIn = (answer = ""): string | undefined => {
  try {
    const parsed: unknown = JSON.parse(answer);
    const words = PLACES.map((place) => valueAt(parsed, place)).find(
      (found): found is string => typeof found === "string" && !!found.trim(),
    );
    const text = words?.replace(/\s+/g, " ").trim();
    return text && text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text;
  } catch {
    // An answer in words or as a page. The technical details show it.
    return undefined;
  }
};
