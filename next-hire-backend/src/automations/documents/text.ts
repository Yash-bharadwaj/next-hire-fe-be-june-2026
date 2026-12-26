import type { FilledBlock } from "../types";

const toLines = (block: FilledBlock): string => {
  switch (block.type) {
    case "heading":
    case "text":
      return block.text;
    case "details":
      return block.rows.map(({ label, text }) => `${label}: ${text}`).join("\n");
    case "bullets":
      return block.items.map((item) => `- ${item}`).join("\n");
    case "table":
      return [block.columns, ...block.rows].map((row) => row.join(" | ")).join("\n");
    case "code":
      return [block.label, block.text].filter(Boolean).join(": ");
    case "button":
      return `${block.label}: ${block.url}`;
    case "line":
      return "---";
  }
};

/** The same without layout, for mail programs that show only text and for the activity page. */
export const toPlainText = (blocks: FilledBlock[]): string => blocks.map(toLines).filter(Boolean).join("\n\n");
