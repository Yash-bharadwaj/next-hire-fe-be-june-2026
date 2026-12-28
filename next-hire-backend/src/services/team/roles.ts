import type { Transaction } from "sequelize";
import { ADMINISTRATION, PERMISSION_KEYS, PERMISSIONS, withNeeds } from "../../access/permissionList";
import type { Viewer } from "../../access/viewer";
import { createError } from "../../middleware/errorHandler";
import { TeamRole } from "../../models";
import type { Reach } from "../../models/TeamRole";
import { applyEdit } from "./changes";
import { saveNamed } from "./departments";
import { changeTeam, loadTeam, statusOf } from "./members";
import { actorIn, assertMayGive } from "./rules";

export interface RoleEdit {
  name: string;
  description?: string | null;
  permissions: string[];
  reach: Reach;
  is_default?: boolean;
}

/** What roles can allow in this person's company. The other companies are for whoever runs the app. */
const permissionsIn = ({ company }: Viewer) =>
  PERMISSION_KEYS.filter((key) => key !== "companies.manage" || company?.is_host);

/** Everything a role can allow, for the pages where that is chosen. */
export const permissionCatalogue = (viewer: Viewer) =>
  permissionsIn(viewer).map((key) => {
    const { group, label, description, needs } = PERMISSIONS[key];
    return { key, group, label, description, needs: needs ?? [] };
  });

/** How many people each role has. Who left doesn't count, but does keep the role for when they return. */
export const listRoles = async (viewer: Viewer) => {
  const [roles, team] = await Promise.all([TeamRole.findAll(), loadTeam()]);
  const people = (id: string) => team.filter((one) => one.role_id === id && statusOf(one) !== "deactivated").length;
  return roles
    .map((role) => ({
      id: role.id,
      name: role.name,
      description: role.description ?? null,
      reach: role.reach,
      is_default: role.is_default,
      is_administrator: role.is_administrator,
      permissions: role.is_administrator ? permissionsIn(viewer) : withNeeds(role.permissions),
      people: people(role.id),
      updated_at: role.updated_at,
    }))
    .sort((a, b) => Number(b.is_administrator) - Number(a.is_administrator) || a.name.localeCompare(b.name));
};

const findRole = async (id: string, transaction: Transaction): Promise<TeamRole> => {
  const role = await TeamRole.findByPk(id, { transaction });
  if (!role) throw createError("This role no longer exists", 404);
  return role;
};

const cleaned = (edit: RoleEdit) => {
  const permissions = withNeeds(edit.permissions);
  if (permissions.length === 0) throw createError("Choose at least one permission", 400);
  // It is given without anybody choosing it, such as for a file of people without roles.
  if (edit.is_default && permissions.some((key) => ADMINISTRATION.includes(key))) {
    throw createError(
      "The default role goes to everyone who is added without another one, so it can't manage users or roles",
      409,
    );
  }
  return { ...edit, permissions };
};

const makeOnlyDefault = async (role: TeamRole, transaction: Transaction) => {
  await TeamRole.update({ is_default: false }, { where: { is_default: true }, transaction });
  await role.update({ is_default: true }, { transaction });
};

export const createRole = (viewer: Viewer, given: RoleEdit): Promise<TeamRole> =>
  changeTeam(async (transaction) => {
    const { is_default, ...edit } = cleaned(given);
    const role = TeamRole.build(edit);
    assertMayGive(actorIn(await loadTeam(transaction), viewer), role);
    await saveNamed(edit.name, () => role.save({ transaction }));
    if (is_default) await makeOnlyDefault(role, transaction);
    return role;
  });

export const updateRole = (viewer: Viewer, id: string, given: RoleEdit, seenAt?: string) =>
  changeTeam(async (transaction) => {
    const role = await findRole(id, transaction);
    const actor = actorIn(await loadTeam(transaction), viewer);
    if (role.is_administrator) throw createError("The Administrator role always allows everything", 409);
    if (seenAt && new Date(seenAt).getTime() !== new Date(role.updated_at).getTime()) {
      throw createError("Someone else has changed this role in the meantime. Check it and try again", 409);
    }
    if (actor.self.role_id === id) throw createError("You can't change the role you have yourself", 403);
    assertMayGive(actor, role);
    const { is_default, ...edit } = cleaned({ ...given, is_default: given.is_default || role.is_default });
    role.set(edit);
    assertMayGive(actor, role);
    await saveNamed(edit.name, () => role.save({ transaction }));
    if (is_default && !role.is_default) await makeOnlyDefault(role, transaction);
  });

/** Everyone who has it gets another role. For those who left it is the default one, unless another was chosen. */
export const deleteRole = (viewer: Viewer, id: string, moveTo?: string) =>
  changeTeam(async (transaction) => {
    const role = await findRole(id, transaction);
    const team = await loadTeam(transaction);
    const actor = actorIn(team, viewer);
    if (role.is_administrator) throw createError("The Administrator role can't be deleted", 409);
    if (role.is_default) throw createError("This is the default role. Make another role the default first", 409);
    assertMayGive(actor, role);
    const people = team.filter(({ role_id }) => role_id === id);
    if (!moveTo && people.some((person) => statusOf(person) !== "deactivated"))
      throw createError(`${role.name} is still in use. Choose another role for its people`, 409);
    if (moveTo === id) throw createError("Choose another role for its people", 409);
    const usual = await TeamRole.findOne({ where: { is_default: true }, transaction, rejectOnEmpty: true });
    for (const person of people) await applyEdit(team, actor, person, { role_id: moveTo ?? usual.id }, transaction);
    await role.destroy({ transaction });
  });
