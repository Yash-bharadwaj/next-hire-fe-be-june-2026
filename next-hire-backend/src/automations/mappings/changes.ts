import type { Change, MappedField, TheirValue } from "../types";

/** What can be done with a value on its way. The app shows exactly these. */
export const CHANGES: { key: Change; label: string; description: string }[] = [
  { key: "plain", label: "Remove Formatting", description: "Takes HTML such as <p> and <br> out of a text" },
  { key: "first_number", label: "First Number", description: "90000-130000 becomes 90000" },
  { key: "last_number", label: "Last Number", description: "90000-130000 becomes 130000" },
  { key: "cents", label: "Cents to Whole Amount", description: "9000000 becomes 90000" },
  { key: "before_comma", label: "Part Before the Comma", description: "Pune, India becomes Pune" },
  { key: "after_comma", label: "Part After the Comma", description: "Pune, India becomes India" },
  { key: "first_word", label: "First Word", description: "Asha Devi Rao becomes Asha" },
  { key: "other_words", label: "All After the First Word", description: "Asha Devi Rao becomes Devi Rao" },
  { key: "day_first", label: "Date with the Day First", description: "05/12/2026 is the 5th of December" },
  { key: "month_first", label: "Date with the Month First", description: "05/12/2026 is the 12th of May" },
  { key: "upper", label: "Uppercase", description: "usd becomes USD" },
  { key: "lower", label: "Lowercase", description: "USD becomes usd" },
  { key: "escape", label: "Safe for Web Pages and Slack", description: "< and > show as signs, not as formatting" },
  { key: "plain_links", label: "No Hidden Links", description: "[Offer](https://…) shows its address" },
];

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

const fromCode = (code: number) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "");

const withSigns = (text: string) =>
  text
    .replace(/&#(\d+);/g, (_whole, code: string) => fromCode(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_whole, code: string) => fromCode(parseInt(code, 16)))
    .replace(/&(\w+);/g, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole);

/** Formatting that was itself written as text, "&lt;p&gt;", as careers pages often send it. */
const ESCAPED_TAG = /&lt;\/?[a-z][^<>]*?&gt;/i;

export const isFormatted = (text: string) => /<\/?[a-z][^>]*>/i.test(text) || ESCAPED_TAG.test(text);

const withoutTags = (html: string) =>
  html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>|<\/(p|div|h[1-6]|ul|ol|tr)\s*>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "");

const withoutFormatting = (text: string) =>
  withSigns(withoutTags(ESCAPED_TAG.test(text) ? withSigns(text) : text))
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** "1,20,000.50", "90.000,50" and "90.000" are written differently, but all are numbers. */
const readNumber = (written: string): number => {
  const digits = written.replace(/\u00a0/g, "").replace(/[.,]+$/, "");
  const [comma, dot] = [digits.lastIndexOf(","), digits.lastIndexOf(".")];
  const last = Math.max(comma, dot);
  const tail = digits.length - last - 1;
  const hasBoth = comma >= 0 && dot >= 0;
  const isRepeated = last >= 0 && digits.indexOf(digits[last]) !== last;
  // Three digits after a single sign are thousands, except in "0.125" and "12345.125".
  const isThousands = tail === 3 && last <= 3 && digits[0] !== "0";
  const isDecimal = last >= 0 && !isRepeated && (hasBoth || !isThousands);
  const whole = isDecimal ? digits.slice(0, last) : digits;
  return Number(`${whole.replace(/[.,]/g, "")}${isDecimal ? `.${digits.slice(last + 1)}` : ""}`);
};

const UNITS: [RegExp, number][] = [
  [/^k/i, 1e3],
  [/^m/i, 1e6],
  [/^l/i, 1e5],
  [/^cr/i, 1e7],
];

/** "90,000 - 1.3 lakh", "$90k": every number in a text. A dash between two numbers is no minus. */
export const numbersIn = (text: string): number[] =>
  [...text.matchAll(/(\d[\d,.\u00a0]*)\s?(k\b|m\b|lakhs?\b|lacs?\b|l\b|crores?\b|cr\b)?/gi)].map(
    ([, digits, unit = ""]) => {
      const times = UNITS.find(([name]) => name.test(unit))?.[1] ?? 1;
      // Rounded, because 1.3 times 100000 is 130000.00000000001 to a computer.
      return Math.round(readNumber(digits) * times * 100) / 100;
    },
  );

const pad = (number: string) => number.padStart(2, "0");

/** "05/12/2026" as 2026-12-05, or the text itself when it isn't such a date. */
const readDate = (text: string, isDayFirst: boolean) => {
  const [, first, second, year] = /^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4}|\d{2})\b/.exec(text) ?? [];
  if (!year) return text;
  const [day, month] = isDayFirst ? [first, second] : [second, first];
  return `${year.length === 2 ? `20${year}` : year}-${pad(month)}-${pad(day)}`;
};

/** Longer texts would keep the server busy, and no field holds them. */
const LONGEST = 50_000;

const applyToText = (given: string, change: Change): string | number | null => {
  const text = given.slice(0, LONGEST);
  const parts = text.split(",").map((part) => part.trim());
  switch (change) {
    case "plain":
      return withoutFormatting(text);
    case "upper":
      return text.toUpperCase();
    case "lower":
      return text.toLowerCase();
    case "first_number":
      return numbersIn(text)[0] ?? null;
    case "last_number":
      return numbersIn(text).at(-1) ?? null;
    case "cents": {
      const [amount] = numbersIn(text);
      return amount === undefined ? null : amount / 100;
    }
    case "before_comma":
      return parts[0];
    case "after_comma":
      return parts.length > 1 ? parts.at(-1)! : null;
    case "first_word":
      return text.trim().split(/\s+/)[0];
    case "other_words":
      return text.trim().split(/\s+/).slice(1).join(" ") || null;
    case "day_first":
      return readDate(text, true);
    case "month_first":
      return readDate(text, false);
    case "escape":
      return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    case "plain_links":
      return text.replace(/\]\(/g, "] (");
  }
};

/** Our word for theirs, whatever their use of capitals and signs. */
export const sameWord = (one: unknown) =>
  String(one)
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .trim();

/** Changes a value as its field says: first how it is written, then the words for it, then what stands in for nothing. */
export const applyRules = (
  value: TheirValue,
  { change, values, otherwise }: Omit<MappedField, "name" | "text">,
): TheirValue => {
  const each = (one: string | number | boolean): string | number | boolean | null => {
    const isNumber = typeof one === "number" && (change === "first_number" || change === "last_number");
    const changed = change && !isNumber ? applyToText(String(one), change) : one;
    const known = values?.find(({ from }) => sameWord(from) === sameWord(changed));
    return known ? known.to : changed;
  };
  const isEmpty = (one: TheirValue) => one === null || one === "" || (Array.isArray(one) && one.length === 0);
  const result = Array.isArray(value)
    ? value.map(each).filter((one): one is string | number | boolean => one !== null && one !== "")
    : isEmpty(value)
      ? null
      : each(value as string);
  return isEmpty(result) ? (otherwise ?? null) : result;
};
