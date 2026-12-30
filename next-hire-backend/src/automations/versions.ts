import { isDeepStrictEqual } from "node:util";
import { Op, type Transaction } from "sequelize";
import { Automation, AutomationTemplate, AutomationVersion, sequelize } from "../models";
import type { VersionAttributes } from "../models/Automation";

/*
 * Every save of an automation or template is kept, so that people can see who
 * changed what, and go back. All changes go through the functions here.
 */

type Item = Automation | AutomationTemplate;

/** What makes up the content of each. A change of anything else is no new version. */
const PARTS = {
  automation: ["name", "event_type", "timing", "match", "conditions", "actions"],
  template: ["name", "title", "content"],
} as const;

const KEEP = 50;

const kindOf = (item: Item) => (item instanceof Automation ? "automation" : "template");

const contentOf = (item: Item): Record<string, unknown> => {
  const all = JSON.parse(JSON.stringify(item.get({ plain: true })));
  return Object.fromEntries(PARTS[kindOf(item)].map((part) => [part, all[part] ?? null]));
};

const remember = (
  item: Item,
  entry: Pick<VersionAttributes, "what" | "parts"> & Partial<VersionAttributes>,
  transaction: Transaction,
) =>
  AutomationVersion.create(
    { item_id: item.id, item_kind: kindOf(item), number: item.version, content: contentOf(item), ...entry },
    { transaction },
  );

export const createWithVersion = async <Created extends Item>(
  build: (transaction: Transaction) => Promise<Created>,
  within?: Transaction,
): Promise<Created> => {
  const work = async (transaction: Transaction) => {
    const item = await build(transaction);
    await remember(item, { what: "created", parts: [], changed_by: item.created_by }, transaction);
    return item;
  };
  return within ? work(within) : sequelize.transaction(work);
};

/** Saves the values. A changed content becomes the next version, and turning on or off is remembered too. */
export const updateWithVersion = (
  item: Item,
  values: Partial<Automation> | Partial<AutomationTemplate>,
  userId: string,
  within?: Transaction,
): Promise<void> => {
  const work = async (transaction: Transaction) => {
    const [before, wasActive, since] = [contentOf(item), item.is_active, item.updated_at];
    (item as Automation).set(values as Partial<Automation>);
    const after = contentOf(item);
    const parts = Object.keys(after).filter((part) => !isDeepStrictEqual(before[part], after[part]));
    const known = { where: { item_id: item.id }, transaction };
    // From before versions were kept.
    if (parts.length && !(await AutomationVersion.count(known))) {
      await remember(item, { what: "created", parts: [], content: before, created_at: since }, transaction);
    }
    if (parts.length) item.version += 1;
    await item.save({ transaction });
    if (parts.length) await remember(item, { what: "changed", parts, changed_by: userId }, transaction);
    if (item.is_active !== wasActive) {
      const what = item.is_active ? "turned_on" : "turned_off";
      await remember(item, { what, parts: [], changed_by: userId }, transaction);
    }
    const tooOld = await AutomationVersion.findAll({
      ...known,
      attributes: ["id"],
      order: [["created_at", "DESC"]],
      offset: KEEP,
      limit: KEEP,
    });
    await AutomationVersion.destroy({ where: { id: { [Op.in]: tooOld.map(({ id }) => id) } }, transaction });
  };
  return within ? work(within) : sequelize.transaction(work);
};

export const deleteWithVersions = (item: Item) =>
  sequelize.transaction(async (transaction) => {
    // What starts an agent goes with it.
    const own = await Automation.findAll({ where: { agent_id: item.id }, attributes: ["id"], transaction });
    await item.destroy({ transaction });
    await AutomationVersion.destroy({ where: { item_id: [item.id, ...own.map(({ id }) => id)] }, transaction });
  });

/** What was changed, the newest first. */
export const versionsOf = (itemId: string) =>
  AutomationVersion.findAll({
    where: { item_id: itemId },
    order: [
      ["created_at", "DESC"],
      ["number", "DESC"],
    ],
  });
