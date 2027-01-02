/** What fits in one message to the server, as text. */
const LARGEST_FILE = 7 * 1024 * 1024;

/** A file the way the server takes it inside a message. */
export const toBase64 = async (file: File): Promise<string> => {
  if (file.size > LARGEST_FILE) throw new Error("Choose a file of up to 7 MB");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("The file can't be read"));
    reader.readAsDataURL(file);
  });
};

const SIGNS: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
const asPageText = (words: string) => words.trim().replace(/[&<>]/g, (sign) => SIGNS[sign]);

/** Puts a detail wherever some words stand in the text of a page, never in what makes up its looks. Tells how often. */
export const replaceWords = (page: string, words: string, detail: string): { page: string; count: number } => {
  const wanted = asPageText(words);
  if (!wanted) return { page, count: 0 };
  let count = 0;
  const parts = page.split(/(<[^>]*>|\{\{[^{}]*\}\})/).map((part, index) => {
    if (index % 2) return part;
    const pieces = part.split(wanted);
    count += pieces.length - 1;
    return pieces.join(detail);
  });
  return { page: parts.join(""), count };
};
