/*
 * Each system reads a text in its own way: signs that are plain words to us
 * can be a link, bold letters or a call to a whole channel there. Whoever adds
 * a system names its style at the field, and never has to think of it again.
 * People always see the text as it was before.
 */

interface TextStyle {
  /** The text as this system has to get it, so that it shows what people wrote. */
  write: (text: string) => string;
  /** More than this the system refuses or cuts off. */
  longest: number;
}

const isListItem = (line = "") => /^\s*([-*]|\d+\.)\s/.test(line);

/** Teams joins lines that have only one line break between them, except in a list. */
const withOpenLines = (text: string) =>
  text.replace(/\r\n/g, "\n").replace(/([^\n]*)\n(?!\n)(?=([^\n]*))/g, (_whole, line: string, next: string) => {
    const isKept = !line || (isListItem(line) && isListItem(next));
    return `${line}${isKept ? "\n" : "\n\n"}`;
  });

export const TEXT_STYLES = {
  /** Its links and mentions are written in < and >. */
  slack: {
    write: (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    longest: 40_000,
  },
  /** Markdown, in which a link could hide its address. */
  teams: { write: (text) => withOpenLines(text.replace(/\]\(/g, "] (")), longest: 20_000 },
  sms: { write: (text) => text, longest: 1_600 },
} satisfies Record<string, TextStyle>;

export type TextStyleName = keyof typeof TEXT_STYLES;
