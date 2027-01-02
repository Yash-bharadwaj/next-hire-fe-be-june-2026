/** The parts that automations/documents/ownPage.ts uses. Neither package brings types along. */
declare module "pdfmake" {
  interface FontFiles {
    normal: string;
    bold: string;
    italics: string;
    bolditalics: string;
  }
  const pdfmake: {
    addFonts(fonts: Record<string, FontFiles>): void;
    setUrlAccessPolicy(isAllowed: (url: string) => boolean): void;
    setLocalAccessPolicy(isAllowed: (path: string) => boolean): void;
    createPdf(document: Record<string, unknown>): { getBuffer(): Promise<Uint8Array> };
  };
  export = pdfmake;
}

declare module "html-to-pdfmake" {
  function htmlToPdfmake(html: string, options: Record<string, unknown>): unknown[];
  export = htmlToPdfmake;
}
