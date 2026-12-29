/** What can be uploaded wherever a document is asked for. The server takes the same (middleware/upload.ts). */
export const DOCUMENTS = {
  accept: ".pdf,.doc,.docx,.rtf,.txt,.jpg,.jpeg,.png,.webp",
  hint: "PDF, DOC, DOCX, TXT, JPG or PNG, up to 10 MB",
};

export type DocumentType = "PDF" | "DOC" | "DOCX" | "IMG" | "OTHER";

const PICTURES = /\.(png|jpe?g|gif|webp|svg|bmp)$/i;

/** ".pdf" for "Resume.pdf" */
export const endingOf = (name: string): string => /\.[a-z0-9]{1,5}$/i.exec(name.split("?")[0])?.[0].toLowerCase() ?? "";

export const documentTypeOf = (name: string): DocumentType => {
  const ending = endingOf(name);
  if (PICTURES.test(ending)) return "IMG";
  const type = ending.slice(1).toUpperCase();
  return type === "PDF" || type === "DOC" || type === "DOCX" ? type : "OTHER";
};
