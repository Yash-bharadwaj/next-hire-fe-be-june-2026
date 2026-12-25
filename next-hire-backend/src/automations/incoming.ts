import { createHash, randomBytes } from "node:crypto";
import { UniqueConstraintError } from "sequelize";
import { RULES } from "../access/rules";
import { createError } from "../middleware/errorHandler";
import { AutomationTemplate, IncomingAddress, IncomingMessage, User } from "../models";
import { actAs } from "./actor";
import { bringIn } from "./mappings/importer";
import { findTarget } from "./mappings/targets";
import { decrypt, encrypt } from "./secrets";

/*
 * Another system can send its data here by itself instead of someone bringing
 * in a file. Each incoming mapping can have an address of its own. Who knows
 * the address may send, so its end is a secret, and a new one closes the old.
 */

const hash = (key: string) => createHash("sha256").update(key).digest("hex");

const newKey = () => {
  const key = randomBytes(24).toString("base64url");
  return { key: encrypt(key), key_hash: hash(key) };
};

/** Turns the address of a mapping on or off, and makes it the first time. */
export const switchAddress = async ({ id, created_by }: AutomationTemplate, isActive: boolean) => {
  const [address] = await IncomingAddress.findOrCreate({
    where: { template_id: id },
    defaults: { template_id: id, created_by, is_active: isActive, ...newKey() },
  });
  return address.update({ is_active: isActive });
};

export const replaceKey = async ({ id }: AutomationTemplate) => {
  const address = await IncomingAddress.findOne({ where: { template_id: id } });
  if (!address) throw createError("Turn the address on first", 409);
  return address.update(newKey());
};

/** The address with its secret end, and what arrived there lately. `base` is where this server is reached. */
export const describeAddress = async (templateId: string, base: string) => {
  const address = await IncomingAddress.findOne({ where: { template_id: templateId } });
  if (!address) return null;
  const messages = await IncomingMessage.findAll({
    where: { address_id: address.id },
    order: [["created_at", "DESC"]],
    limit: 10,
  });
  return {
    url: `${base}/${decrypt(address.key)}`,
    is_active: address.is_active,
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

const assertMaySend = async (address: IncomingAddress | null): Promise<AutomationTemplate> => {
  const template = address?.template;
  if (!template) throw createError("There is nothing at this address", 404);
  if (!address.is_active || !template.is_active) throw createError("This address is turned off", 403);
  const owner = await User.findByPk(address.created_by, { attributes: ["role", "status"] });
  const target = findTarget(template.module);
  const audience = target && RULES[target.addRule];
  const mayAdd = owner?.status === "active" && Array.isArray(audience) && audience.includes(owner.role);
  if (!mayAdd) throw createError("The owner of this address can't add these records any more", 403);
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

/** Takes in what another system sent, as if the owner of the address had brought in a file. */
export const receive = async (key: string, data: unknown, senderId?: string): Promise<Received> => {
  const address = await findAddress(key);
  const template = await assertMaySend(address);
  const message = await openMessage(address!.id, senderId?.slice(0, 200) || undefined);
  if (message.finished_at) return message;
  try {
    const rows = await actAs({ userId: template.created_by, source: "incoming" }, () =>
      bringIn(template, JSON.stringify(data)),
    );
    const count = (status: string) => rows.filter((row) => row.status === status).length;
    return await message.update({
      added: count("new"),
      updated: count("changed"),
      unchanged: count("same"),
      problems: rows.flatMap(({ row, problems }) => problems.map((problem) => ({ record: row, ...problem }))),
      finished_at: new Date(),
    });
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
