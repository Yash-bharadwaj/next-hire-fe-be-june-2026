import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes } from "node:crypto";

const keyFrom = (source: string) => Buffer.from(hkdfSync("sha256", source, "", "automation-connections", 32));

/**
 * SECRETS_KEY encrypts what people store for their connections. Without it the
 * key follows from JWT_SECRET, so changing JWT_SECRET then makes them unreadable.
 */
const key = () => {
  const source = process.env.SECRETS_KEY || process.env.JWT_SECRET;
  if (!source) throw new Error("SECRETS_KEY or JWT_SECRET is needed to store secrets");
  return keyFrom(source);
};

export const encrypt = (text: string): string => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const sealed = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), sealed].map((part) => part.toString("base64")).join(".");
};

const decryptWith = (key: Buffer, stored: string): string => {
  const [iv, tag, sealed] = stored.split(".").map((part) => Buffer.from(part, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(sealed), decipher.final()]).toString("utf8");
};

/** The text of a secret from before SECRETS_KEY was set, or undefined when it isn't one. */
export const readOldSecret = (stored: string): string | undefined => {
  const { SECRETS_KEY, JWT_SECRET } = process.env;
  if (!SECRETS_KEY || !JWT_SECRET) return undefined;
  try {
    return decryptWith(keyFrom(JWT_SECRET), stored);
  } catch {
    return undefined;
  }
};

export const decrypt = (stored: string): string => readOldSecret(stored) ?? decryptWith(key(), stored);

/*
 * The address of a connection is often all that someone needs to send there,
 * so it is stored like a key. One from before that is still plain text.
 */
const SEALED = "sealed:";
/** Shown when the key of the server was changed, so that the person can enter the address again. */
const LOST_ADDRESS = "https://address-is-lost.invalid/";

export const isSealed = (stored: string) => stored.startsWith(SEALED);
export const sealAddress = (address: string) => `${SEALED}${encrypt(address)}`;
export const openAddress = (stored: string): string => {
  if (!isSealed(stored)) return stored;
  try {
    return decrypt(stored.slice(SEALED.length));
  } catch {
    return LOST_ADDRESS;
  }
};

/** Whether it has to be stored again: it is plain text, or sealed with the key from before. */
export const isOldAddress = (stored: string) =>
  !isSealed(stored) || readOldSecret(stored.slice(SEALED.length)) !== undefined;

export const hashOf = (key: string) => createHash("sha256").update(key).digest("hex");

/** The secret end of an address: encrypted to show it to its owner, and hashed to find it. */
export const newAddressKey = () => {
  const key = randomBytes(24).toString("base64url");
  return { key: encrypt(key), key_hash: hashOf(key) };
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
