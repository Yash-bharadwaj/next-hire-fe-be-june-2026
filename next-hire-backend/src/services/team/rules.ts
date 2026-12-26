import type { Transaction } from "sequelize";
import { ADMINISTRATION } from "../../access/permissionList";
import type { Viewer } from "../../access/viewer";
import { createError } from "../../middleware/errorHandler";
import { TeamRole } from "../../models";
import { lineAbove, managersOf, nameOf, statusOf, type TeamRecord } from "./members";

/** Whoever changes the team, with their own record in it. */
export interface Actor {
  viewer: Viewer;
  self: TeamRecord;
}

export const actorIn = (team: TeamRecord[], viewer: Viewer): Actor => ({
  viewer,
  self: findIn(team, viewer.userId),
});

export const findIn = (team: TeamRecord[], id: string): TeamRecord => {
  const person = team.find(({ user_id }) => user_id === id);
  if (!person) throw createError("This person isn't in the team", 404);
  return person;
};

const isAdministrator = ({ self }: Actor) => !!self.teamRole?.is_administrator;

/** Rights to manage people or roles that this person doesn't have themselves. */
const holdsMoreThan = ({ viewer }: Actor, permissions: readonly string[]) =>
  ADMINISTRATION.some((key) => permissions.includes(key) && !viewer.permissions.has(key));

/** Nobody may hand out, or take away, rights over people that they don't hold. */
export const assertMayGive = (actor: Actor, role: TeamRole) => {
  if (isAdministrator(actor)) return;
  if (role.is_administrator) throw createError("Only an administrator can make someone an administrator", 403);
  if (holdsMoreThan(actor, role.permissions)) {
    throw createError(`The role ${role.name} manages more than yours does. Ask an administrator to give it`, 403);
  }
};

export const assertMayChange = (actor: Actor, person: TeamRecord) => {
  if (isAdministrator(actor) || person === actor.self || !person.teamRole) return;
  if (person.teamRole.is_administrator || holdsMoreThan(actor, person.teamRole.permissions)) {
    throw createError(`Only an administrator can change ${nameOf(person)}, whose role manages more than yours`, 403);
  }
};

/** The app must never be left without someone who can manage it. */
export const assertStillAdministered = (team: TeamRecord[], leaving: ReadonlySet<string>) => {
  const administrators = team.filter((one) => one.teamRole?.is_administrator && statusOf(one) === "active");
  if (
    administrators.some(({ user_id }) => leaving.has(user_id)) &&
    administrators.every((one) => leaving.has(one.user_id))
  ) {
    throw createError(
      `${nameOf(administrators[0])} is the only administrator. Make someone else an administrator first`,
      409,
    );
  }
};

/** Refuses a manager who left, who is the person themselves, or who works somewhere below them. */
export const assertMayLead = (team: TeamRecord[], person: TeamRecord, managerId: string) => {
  const manager = findIn(team, managerId);
  const name = nameOf(person);
  if (manager === person) throw createError(`${name} can't report to themselves`, 409);
  if (statusOf(manager) === "deactivated") {
    throw createError(`${nameOf(manager)} is deactivated and can't lead anyone`, 409);
  }
  const line = lineAbove(managerId, managersOf(team));
  if (!line.includes(person.user_id)) return;
  const between = line.slice(0, line.indexOf(person.user_id)).map((id) => nameOf(findIn(team, id)));
  const through = between.length ? ` through ${between.join(" and ")}` : "";
  throw createError(
    `${nameOf(manager)} reports to ${name}${through}, so ${name} can't report to ${nameOf(manager)}`,
    409,
  );
};

export const findRole = async (id: string, transaction: Transaction): Promise<TeamRole> => {
  const role = await TeamRole.findByPk(id, { transaction });
  if (!role) throw createError("This role no longer exists. Choose another one", 409);
  return role;
};
