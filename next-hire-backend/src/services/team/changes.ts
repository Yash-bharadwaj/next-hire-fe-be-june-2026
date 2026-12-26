import type { Transaction } from "sequelize";
import type { Viewer } from "../../access/viewer";
import { createError } from "../../middleware/errorHandler";
import { Department, TeamChange } from "../../models";
import { changeTeam, loadTeam, nameOf, statusOf, type TeamRecord } from "./members";
import {
  actorIn,
  assertMayChange,
  assertMayGive,
  assertMayLead,
  assertStillAdministered,
  findIn,
  findRole,
  type Actor,
} from "./rules";

/** What can be changed about someone. A field that is left out stays as it is, null empties it. */
export interface PersonEdit {
  first_name?: string;
  last_name?: string | null;
  job_title?: string | null;
  phone?: string | null;
  role_id?: string;
  department_id?: string | null;
  manager_id?: string | null;
}

interface HistoryEntry {
  kind: string;
  old_value?: string | null;
  new_value?: string | null;
}

/** Adds to someone's history. Without an actor the entry says that they did it themselves. */
export const remember = async (
  userId: string,
  entries: HistoryEntry[],
  actor: TeamRecord | undefined,
  transaction: Transaction,
) => {
  await TeamChange.bulkCreate(
    entries.map((entry) => ({
      ...entry,
      user_id: userId,
      actor_id: actor?.user_id,
      actor_name: actor && nameOf(actor),
    })),
    { transaction },
  );
};

const TEXTS = ["first_name", "last_name", "job_title", "phone"] as const;

/** Changes one person of a team that was loaded in this transaction, and keeps that team up to date. */
export const applyEdit = async (
  team: TeamRecord[],
  actor: Actor,
  person: TeamRecord,
  edit: PersonEdit,
  transaction: Transaction,
) => {
  assertMayChange(actor, person);
  const history: HistoryEntry[] = [];

  for (const field of TEXTS) {
    const value = edit[field];
    if (value === undefined || (value || null) === (person[field] || null)) continue;
    history.push({ kind: field, old_value: person[field], new_value: value });
    person.set(field, value ?? undefined);
    if (value === null) person.setDataValue(field, null as never);
  }

  if (edit.role_id && edit.role_id !== person.role_id) {
    if (person === actor.self) {
      throw createError("You can't change your own role. Ask another administrator to do it", 403);
    }
    const role = await findRole(edit.role_id, transaction);
    assertMayGive(actor, role);
    if (!role.is_administrator) assertStillAdministered(team, new Set([person.user_id]));
    history.push({ kind: "role", old_value: person.teamRole?.name, new_value: role.name });
    person.role_id = role.id;
    person.teamRole = role;
  }

  if (edit.department_id !== undefined && edit.department_id !== (person.department_id ?? null)) {
    const department = edit.department_id ? await Department.findByPk(edit.department_id, { transaction }) : null;
    if (edit.department_id && !department) {
      throw createError("This department no longer exists. Choose another one", 409);
    }
    history.push({ kind: "department", old_value: person.department?.name, new_value: department?.name });
    person.department_id = department?.id ?? null;
    person.department = department;
  }

  if (edit.manager_id !== undefined && edit.manager_id !== (person.manager_id ?? null)) {
    if (edit.manager_id) assertMayLead(team, person, edit.manager_id);
    const before = person.manager_id && team.find(({ user_id }) => user_id === person.manager_id);
    history.push({
      kind: "manager",
      old_value: before ? nameOf(before) : null,
      new_value: edit.manager_id ? nameOf(findIn(team, edit.manager_id)) : null,
    });
    person.manager_id = edit.manager_id;
  }

  if (history.length === 0) return;
  await person.save({ transaction });
  await remember(person.user_id, history, actor.self, transaction);
};

/** `seenAt`: when the person was last changed according to the one who edits, so that no other edit gets lost. */
export const updatePerson = (viewer: Viewer, id: string, edit: PersonEdit, seenAt?: string) =>
  changeTeam(async (transaction) => {
    const team = await loadTeam(transaction);
    const person = findIn(team, id);
    if (seenAt && new Date(seenAt).getTime() !== new Date(person.updated_at).getTime()) {
      throw createError(
        `Someone else has changed ${nameOf(person)} in the meantime. Check the details and try again`,
        409,
      );
    }
    await applyEdit(team, actorIn(team, viewer), person, edit, transaction);
  });

/** The same change for several people. If it isn't possible for one of them, nobody is changed. */
export const updatePeople = (viewer: Viewer, ids: string[], edit: PersonEdit) =>
  changeTeam(async (transaction) => {
    const team = await loadTeam(transaction);
    const actor = actorIn(team, viewer);
    for (const id of new Set(ids)) {
      const person = findIn(team, id);
      if (statusOf(person) === "deactivated") throw createError(`${nameOf(person)} is deactivated`, 409);
      await applyEdit(team, actor, person, edit, transaction);
    }
  });
