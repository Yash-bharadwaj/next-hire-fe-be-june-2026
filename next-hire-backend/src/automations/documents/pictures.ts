import { createHash } from "node:crypto";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { createError } from "../../middleware/errorHandler";
import { AutomationPicture } from "../../models";

export interface Picture {
  type: "image/jpeg" | "image/png";
  content: Buffer;
}

const LARGEST = 300 * 1024;

/**
 * Checks a logo that someone uploads as "data:image/jpeg;base64,...". Only JPEG,
 * which goes into a PDF as it is. A broken PNG would have to be unpacked there.
 */
const readLogo = (value: unknown) => {
  const data = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(typeof value === "string" ? value : "")?.[1];
  if (!data) throw createError("Choose a picture", 400);
  const content = Buffer.from(data, "base64");
  if (content.length > LARGEST) throw createError("The picture is too large", 413);
  try {
    const pdf = new PDFDocument() as unknown as { openImage: (from: Buffer) => { width: number; height: number } };
    const { width, height } = pdf.openImage(content);
    if (!(width > 0 && height > 0)) throw new Error("no size");
    return { data, width, height, hash: createHash("sha256").update(content).digest("hex") };
  } catch {
    throw createError("This picture can't be read. Try another one.", 400);
  }
};

/** Keeps a logo. A picture never changes, so what was sent before always looks the same. */
export const keepLogo = async (value: unknown, userId: string) => {
  const { hash, ...values } = readLogo(value);
  const [picture] = await AutomationPicture.findOrCreate({
    where: { created_by: userId, hash },
    defaults: { created_by: userId, hash, ...values },
  });
  return picture;
};

export interface Logo extends Picture {
  /** How large to draw it, in points or pixels. */
  width: number;
  height: number;
}

const ROOM = { width: 200, height: 60 };

export const findLogo = async (id: string | undefined): Promise<Logo | undefined> => {
  const picture = id ? await AutomationPicture.findByPk(id) : null;
  if (!picture) return undefined;
  const scale = Math.min(ROOM.width / picture.width, ROOM.height / picture.height, 1);
  return {
    type: "image/jpeg",
    content: Buffer.from(picture.data, "base64"),
    width: Math.round(picture.width * scale),
    height: Math.round(picture.height * scale),
  };
};

export const drawCode = async (text: string): Promise<Picture> => ({
  type: "image/png",
  content: await QRCode.toBuffer(text, { margin: 1, width: 300 }),
});

/** Where a picture of a page is: in the page itself, or attached to the email. */
export type PictureSource = (picture: Picture) => string;

/** Fits in the page, so the file works anywhere. */
export const inPage: PictureSource = ({ type, content }) => `data:${type};base64,${content.toString("base64")}`;
