import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { Candidate } from "../models";
import { isUuid } from "../utils/uuid";

/**
 * The link in every automatic email with which a candidate stops them, without
 * signing in. It only works for that, and only for the candidate it was made for.
 */

const sign = (candidateId: string) => {
  const source = process.env.JWT_SECRET;
  if (!source) throw new Error("JWT_SECRET is needed for the link that stops emails");
  const key = Buffer.from(hkdfSync("sha256", source, "", "stop-emails", 32));
  return createHmac("sha256", key).update(candidateId).digest("base64url");
};

export const stopUrl = (candidateId: string): string => {
  const app = process.env.FRONTEND_URL?.trim().replace(/\/$/, "") || "http://localhost:8080";
  return `${app}/stop-emails/${candidateId}.${sign(candidateId)}`;
};

/** The candidate whose link this is, or nobody when it was changed. */
export const candidateOfLink = async (token: string): Promise<Candidate | null> => {
  const [id, given = ""] = token.split(".");
  if (!isUuid(id)) return null;
  const [mine, theirs] = [Buffer.from(sign(id)), Buffer.from(given)];
  if (mine.length !== theirs.length || !timingSafeEqual(mine, theirs)) return null;
  return Candidate.findByPk(id, { attributes: ["id", "stopped_emails_at"] });
};

export const wantsNoEmails = async (candidateId: string): Promise<boolean> =>
  !!(await Candidate.findByPk(candidateId, { attributes: ["stopped_emails_at"] }))?.stopped_emails_at;
