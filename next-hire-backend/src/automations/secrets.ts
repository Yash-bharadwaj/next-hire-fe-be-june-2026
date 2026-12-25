import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

/**
 * SECRETS_KEY encrypts what people store for their connections. Without it the
 * key follows from JWT_SECRET, so changing JWT_SECRET then makes them unreadable.
 */
const key = () => {
  const source = process.env.SECRETS_KEY || process.env.JWT_SECRET;
  if (!source) throw new Error("SECRETS_KEY or JWT_SECRET is needed to store secrets");
  return Buffer.from(hkdfSync("sha256", source, "", "automation-connections", 32));
};

export const encrypt = (text: string): string => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const sealed = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), sealed].map((part) => part.toString("base64")).join(".");
};

export const decrypt = (stored: string): string => {
  const [iv, tag, sealed] = stored.split(".").map((part) => Buffer.from(part, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(sealed), decipher.final()]).toString("utf8");
};

/** A signing secret in the form of the Standard Webhooks specification. */
export const newSigningSecret = () => `whsec_${randomBytes(32).toString("base64")}`;

/** The headers a receiver checks to know that a message is ours, unchanged and recent. */
export const signatureHeaders = (secret: string, id: string, body: string, now = new Date()) => {
  const timestamp = Math.floor(now.getTime() / 1000).toString();
  const signingKey = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const signature = createHmac("sha256", signingKey).update(`${id}.${timestamp}.${body}`).digest("base64");
  return { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` };
};
