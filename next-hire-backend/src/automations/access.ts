import { mayUse } from "../access/permissions";
import { RULES, type Audience, type RuleName } from "../access/rules";
import { findViewer } from "../access/viewer";
import { Automation } from "../models";
import { MODULES, type ModuleKey } from "./catalogue";

/**
 * Whether a rule lets this person do something with the record right now, the
 * same as in the app. Someone whose account was closed may do nothing.
 */
export const mayDo = async (userId: string, rule: RuleName, recordId: string): Promise<boolean> => {
  const viewer = await findViewer(userId);
  if (!viewer) return false;
  const audience: Audience = RULES[rule];
  if (typeof audience === "string" || !("isAllowed" in audience)) return mayUse(viewer, rule);
  return audience.isAllowed(viewer, recordId);
};

export const maySee = (userId: string, module: ModuleKey, recordId: string) =>
  mayDo(userId, MODULES[module].rule, recordId);

/** Of the people with an automation switched on, those who may see this record. */
export const automationOwnersWhoSee = async (module: ModuleKey, recordId: string): Promise<string[]> => {
  const rows = await Automation.findAll({ where: { is_active: true }, attributes: ["created_by", "event_type"] });
  const owners = new Set(rows.filter((row) => row.event_type.startsWith(`${module}.`)).map((row) => row.created_by));
  const checked = await Promise.all([...owners].map(async (id) => ((await maySee(id, module, recordId)) ? id : null)));
  return checked.filter((id) => id !== null);
};
