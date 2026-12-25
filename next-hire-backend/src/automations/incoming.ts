import { createHash, randomBytes } from "node:crypto";
import { UniqueConstraintError } from "sequelize";
import { RULES } from "../access/rules";
import { createError } from "../middleware/errorHandler";
import { AutomationTemplate, FirstMessage, IncomingAddress, IncomingMessage, User } from "../models";
import { sequelize } from "../config/database";
import { actAs } from "./actor";
import { bringIn } from "./mappings/importer";
import { findTarget } from "./mappings/targets";
import { explain } from "./problems";
import { decrypt, encrypt } from "./secrets";

/*
 * Another system can send its data here by itself instead of someone bringing
 * in a file. Each incoming mapping can have an address of its own. Who knows
 * the address may send, so its end is a secret, and a new one closes the old.
 * Before there is a mapping, an address can wait for the first message, which
 * then serves as the example.
 */

const hash = (key: string) => createHash("sha256").update(key).digest("hex");

const newKey = () => {
  const key = randomBytes(24).toString("base64url");
  return { key: encrypt(key), key_hash: hash(key) };
};

/** How data gets into this mapping. Made the first time, and closed until someone opens it. */
export const incomingOf = async ({ id, created_by }: AutomationTemplate) => {
  const [address] = await IncomingAddress.findOrCreate({
    where: { template_id: id },
    defaults: { template_id: id, created_by, is_active: false, ...newKey() },
  });
  return address;
};

/** Turns the address of a mapping on or off. */
export const switchAddress = async (template: AutomationTemplate, isActive: boolean) =>
  (await incomingOf(template)).update({ is_active: isActive });

/** The mapping made of a first message goes on at the same address, so nothing changes for the sender. */
export const takeOverFirst = async (template: AutomationTemplate) => {
  const address = await incomingOf(template);
  const first = await FirstMessage.findOne({ where: { created_by: template.created_by } });
  if (!first) return address.update({ is_active: true });
  const { key, key_hash } = first;
  return sequelize.transaction(async (transaction) => {
    await first.destroy({ transaction });
    return address.update({ key, key_hash, is_active: true }, { transaction });
  });
};

/** An address that waits for a first message. A new one closes the one before. */
export const waitForFirst = async (created_by: string) => {
  const [first] = await FirstMessage.findOrCreate({ where: { created_by }, defaults: { created_by, ...newKey() } });
  return first.update({ ...newKey(), text: null });
};

export const findFirst = (created_by: string) => FirstMessage.findOne({ where: { created_by } });

export const addressAt = (base: string, { key }: Pick<IncomingAddress, "key">) => `${base}/${decrypt(key)}`;

const LONGEST_FIRST = 1_000_000;

/** Keeps the newest message at an address that waits for one. False: there is no such address. */
export const receiveFirst = async (key: string, data: unknown): Promise<boolean> => {
  const first = await FirstMessage.findOne({ where: { key_hash: hash(key) } });
  if (!first) return false;
  const text = JSON.stringify(data);
  if (text.length > LONGEST_FIRST) throw createError("This is too long for an example. Send one or a few records", 413);
  // The database can't store an empty character.
  await first.update({ text: text.split("\\u0000").join("") });
  return true;
};

export const replaceKey = async ({ id }: AutomationTemplate) => {
  const address = await IncomingAddress.findOne({ where: { template_id: id } });
  if (!address) throw createError("Turn the address on first", 409);
  return address.update(newKey());
};

/** How data gets into a mapping, and what came lately. `base` is where this server is reached. */
export const describeIncoming = async (templateId: string, base: string) => {
  const address = await IncomingAddress.findOne({ where: { template_id: templateId } });
  if (!address) return { address: null, fetch: null, messages: [] };
  const { is_active, fetch, next_fetch_at, last_fetch } = address;
  const messages = await IncomingMessage.findAll({
    where: { address_id: address.id },
    order: [["created_at", "DESC"]],
    limit: 10,
  });
  return {
    address: { url: addressAt(base, address), is_active },
    fetch: fetch && {
      ...fetch,
      is_active: !!next_fetch_at,
      next_at: next_fetch_at,
      last: last_fetch && { ...last_fetch, problem: explain(last_fetch.problem) ?? null },
    },
    messages: messages.map((message) => message.toJSON()),
  };
};

export type Received = Pick<IncomingMessage, "added" | "updated" | "unchanged" | "problems">;

/** Longer than taking in the biggest message can take. */
const BUSY_FOR = 5 * 60_000;

/** The message with this number, new or as it was dealt with before. */
const openMessage = async (address_id: string, sender_id?: string): Promise<IncomingMessage> => {
  try {
    return await IncomingMessage.create({ address_id, sender_id, added: 0, updated: 0, unchanged: 0, problems: [] });
  } catch (error) {
    if (!(error instanceof UniqueConstraintError)) throw error;
    const known = await IncomingMessage.findOne({ where: { address_id, sender_id }, rejectOnEmpty: true });
    if (known.finished_at) return known;
    if (Date.now() - known.created_at.getTime() < BUSY_FOR) {
      throw createError("This message is still being taken in. Try again in a few minutes.", 409);
    }
    // The server stopped in the middle of it. What was saved then is recognised by its unique ID.
    return known;
  }
};

/** Whether the owner of a mapping may still add the records that it makes. */
export const mayStillAdd = async ({ module, created_by }: AutomationTemplate): Promise<boolean> => {
  const owner = await User.findByPk(created_by, { attributes: ["role", "status"] });
  const target = findTarget(module);
  const audience = target && RULES[target.addRule];
  return owner?.status === "active" && Array.isArray(audience) && audience.includes(owner.role);
};

const assertMaySend = async (address: IncomingAddress | null): Promise<AutomationTemplate> => {
  const template = address?.template;
  if (!template) throw createError("There is nothing at this address", 404);
  if (!address.is_active || !template.is_active) throw createError("This address is turned off", 403);
  if (!(await mayStillAdd(template))) {
    throw createError("The owner of this address can't add these records any more", 403);
  }
  return template;
};

const findAddress = (key: string) =>
  IncomingAddress.findOne({
    where: { key_hash: hash(key) },
    include: [{ model: AutomationTemplate, as: "template" }],
  });

/** For a message that says it is only a test: whether a real one would be let in. */
export const receiveTest = async (key: string) => {
  await assertMaySend(await findAddress(key));
};

/** Adds and changes records with what another system said, as if the owner had brought in a file. */
export const takeIn = async (template: AutomationTemplate, text: string): Promise<Received> => {
  const rows = await actAs({ userId: template.created_by, source: "incoming" }, () => bringIn(template, text));
  const count = (status: string) => rows.filter((row) => row.status === status).length;
  return {
    added: count("new"),
    updated: count("changed"),
    unchanged: count("same"),
    problems: rows.flatMap(({ row, problems }) => problems.map((problem) => ({ record: row, ...problem }))),
  };
};

/** Takes in what another system sent, as if the owner of the address had brought in a file. */
export const receive = async (key: string, data: unknown, senderId?: string): Promise<Received> => {
  const address = await findAddress(key);
  const template = await assertMaySend(address);
  const message = await openMessage(address!.id, senderId?.slice(0, 200) || undefined);
  if (message.finished_at) return message;
  try {
    return await message.update({ ...(await takeIn(template, JSON.stringify(data))), finished_at: new Date() });
  } catch (error) {
    // Nothing of it can be used, such as a list without records. It counts as dealt with once it is corrected.
    const { statusCode, message: text } = error as Error & { statusCode?: number };
    if (!statusCode) {
      await message.destroy();
      throw error;
    }
    return message.update({ problems: [{ record: 0, label: "Message", text }], finished_at: new Date() });
  }
};
