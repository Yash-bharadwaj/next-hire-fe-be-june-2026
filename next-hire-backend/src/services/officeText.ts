/*
 * Text out of files that call themselves ".doc" without being one. Job portals
 * and older programs save RTF or a web page under that name, and Word opens them.
 */

/** Groups in RTF that hold no words of the text itself. */
const WITHOUT_TEXT = new Set(["fonttbl", "colortbl", "stylesheet", "listtable", "info", "pict", "object", "themedata"]);
const RTF_MARKS: Record<string, string> = {
  par: "\n",
  line: "\n",
  row: "\n",
  sect: "\n",
  page: "\n",
  tab: "\t",
  cell: "\t",
  bullet: "•",
  endash: "–",
  emdash: "—",
  lquote: "‘",
  rquote: "’",
  ldblquote: "“",
  rdblquote: "”",
};
/** A command such as \par or \u8211, a letter as \'e9, a mark such as \~, a bracket, or plain text. */
const RTF_PARTS = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z'])|([{}])|([^\\{}\r\n]+)/gi;
const windows1252 = new TextDecoder("windows-1252");

export const readRtf = (source: string): string => {
  let text = "";
  /** For each open group: whether its words count, and how many letters stand in for one that old programs don't know. */
  let group = { isText: true, instead: 1 };
  const outer: (typeof group)[] = [];
  let toSkip = 0;
  const add = (words: string) => {
    const kept = words.slice(toSkip);
    toSkip = Math.max(0, toSkip - words.length);
    if (group.isText) text += kept;
  };
  for (const [, command, number, letter, mark, bracket, words] of source.matchAll(RTF_PARTS)) {
    if (bracket === "{") outer.push({ ...group });
    else if (bracket === "}") group = outer.pop() ?? group;
    else if (mark === "*") group.isText = false;
    else if (mark) add(mark === "~" ? " " : /[{}\\]/.test(mark) ? mark : "");
    else if (letter) add(windows1252.decode(Buffer.from(letter, "hex")));
    else if (words) add(words);
    else if (WITHOUT_TEXT.has(command)) group.isText = false;
    else if (command === "uc") group.instead = Number(number ?? 1);
    else if (command === "u") {
      add(String.fromCharCode(Number(number) & 0xffff));
      toSkip = group.instead;
    } else if (RTF_MARKS[command]) add(RTF_MARKS[command]);
  }
  return text;
};

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  bull: "•",
  middot: "·",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  szlig: "ß",
};
/** "&eacute;" is a letter with a mark on it. */
const MARKS: Record<string, string> = {
  grave: "\u0300",
  acute: "\u0301",
  circ: "\u0302",
  tilde: "\u0303",
  uml: "\u0308",
  ring: "\u030a",
  caron: "\u030c",
  cedil: "\u0327",
};
const decodeEntity = (whole: string, name: string) => {
  if (!name.startsWith("#")) {
    const mark = MARKS[name.slice(1)];
    return mark ? `${name[0]}${mark}`.normalize("NFC") : (ENTITIES[name.toLowerCase()] ?? whole);
  }
  const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
};

export const readHtml = (source: string): string =>
  source
    .replace(/<!--[\s\S]*?-->|<(head|style|script)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<br\b[^>]*>|<\/(p|div|tr|li|h\d|table)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, "\t")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x?[\da-f]+|[a-z]+);/gi, decodeEntity);
