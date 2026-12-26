import type { EmailAttachment } from "../../utils/email";
import type { FilledDocument } from "../types";
import { toHtmlEmail, type EmailLook } from "./html";
import type { PictureSource } from "./pictures";

/** The page of an email, with its pictures beside it: mail programs don't show those inside the page. */
export const layOutEmail = async (document: FilledDocument, look: Omit<EmailLook, "sourceOf"> = {}) => {
  const pictures: EmailAttachment[] = [];
  const sourceOf: PictureSource = ({ type, content }) => {
    const cid = `picture-${pictures.length + 1}`;
    pictures.push({ filename: `${cid}.${type.split("/")[1]}`, content, contentType: type, cid });
    return `cid:${cid}`;
  };
  return { html: await toHtmlEmail(document, { ...look, sourceOf }), pictures };
};
