import { isDeepStrictEqual } from "node:util";
import { Op, type Transaction } from "sequelize";
import { Automation, AutomationEventType, AutomationTemplate, sequelize } from "../models";
import { userNames } from "../utils/userNames";
import { findEvent } from "./catalogue";
import { connectionIdOf, type Action } from "./types";
import { createWithVersion } from "./versions";

/*
 * An automation always works with the access of its owner, so a shared one is
 * not run for others. Whoever wants it takes a copy, which is off until they
 * turn it on, sees only their own records, and goes on when the colleague
 * leaves. Connections hold keys and are never shared.
 */

const withoutConnection = (action: Action): Action =>
  connectionIdOf(action) === undefined ? action : ({ ...action, connection_id: "" } as Action);

/** What colleagues share, and whether this person already took it. */
export const listShared = async (userId: string) => {
  const shared = await Automation.findAll({
    where: { is_shared: true, created_by: { [Op.ne]: userId } },
    order: [["name", "ASC"]],
  });
  const [names, copies] = await Promise.all([
    userNames([...new Set(shared.map(({ created_by }) => created_by))]),
    Automation.findAll({
      where: { created_by: userId, copied_from: shared.map(({ id }) => id) },
      attributes: ["id", "copied_from", "copied_version"],
    }),
  ]);
  return Promise.all(
    shared.map(async (one) => {
      const { id, name, event_type, timing, match, conditions, version, created_by } = one;
      const own = copies.filter(({ copied_from }) => copied_from === id);
      return {
        id,
        name,
        event_type,
        timing,
        match,
        conditions,
        actions: one.actions.map(withoutConnection),
        shared_by: names.get(created_by) ?? "A colleague",
        /** Their own events are not in anyone else's catalogue. */
        event: await findEvent(event_type),
        taken: own.length > 0,
        is_newer: own.length > 0 && own.every(({ copied_version }) => (copied_version ?? 0) < version),
      };
    }),
  );
};

const TEMPLATE_KEYS = ["template_id", "attachment_id", "mapping_id", "agent_id"] as const;

/** The same template among this person's own: one they have already, or a new copy. */
const takeTemplate = async (id: string, from: string, userId: string, transaction: Transaction) => {
  const template = await AutomationTemplate.findOne({ where: { id, created_by: from }, transaction });
  if (!template) return id;
  const { kind, module, name, title, content } = template;
  const same = await AutomationTemplate.findAll({ where: { created_by: userId, kind, module, name }, transaction });
  const known = same.find((one) => one.title === title && isDeepStrictEqual(one.content, content));
  if (known) return known.id;
  const values = { kind, module, name, title, content, created_by: userId };
  return (await createWithVersion((within) => AutomationTemplate.create(values, { transaction: within }), transaction))
    .id;
};

const takeEvent = async (type: string, userId: string, transaction: Transaction) => {
  if (!type.startsWith("custom:")) return type;
  const own = await AutomationEventType.findByPk(type.slice("custom:".length), { transaction });
  if (!own) return type;
  const { name, module, field, from_value, to_value } = own;
  const values = { name, module, field, from_value, to_value, created_by: userId };
  const [copy] = await AutomationEventType.findOrCreate({ where: values, defaults: values, transaction });
  return `custom:${copy.id}`;
};

/** A copy for this person, with the templates and the event it needs. It is off. */
export const copyAutomation = (automation: Automation, userId: string, timeZone?: string) =>
  sequelize.transaction(async (transaction) => {
    const { created_by: owner, name, timing, match, conditions } = automation;
    const isOwn = owner === userId;
    const takeAction = async (action: Action): Promise<Action> => {
      const taken: Record<string, unknown> = { ...withoutConnection(action) };
      for (const key of TEMPLATE_KEYS) {
        if (taken[key]) taken[key] = await takeTemplate(String(taken[key]), owner, userId, transaction);
      }
      return taken as unknown as Action;
    };
    const actions: Action[] = [];
    // One after the other: two actions can use the same template.
    for (const action of automation.actions) actions.push(isOwn ? action : await takeAction(action));
    const values = {
      created_by: userId,
      name: isOwn ? `${name.slice(0, 113)} (copy)` : name,
      event_type: isOwn ? automation.event_type : await takeEvent(automation.event_type, userId, transaction),
      timing,
      match,
      conditions,
      actions,
      time_zone: timeZone ?? automation.time_zone,
      is_active: false,
      ...(!isOwn && { copied_from: automation.id, copied_version: automation.version }),
    };
    return createWithVersion((within) => Automation.create(values, { transaction: within }), transaction);
  });
