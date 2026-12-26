import { Op, QueryTypes } from "sequelize";
import { Recruiter, sequelize, TeamRole, User } from "../models";
import type { PermissionKey } from "./permissionList";

export type Role = User["role"];

/** Whoever asks for something, with all that decides what they get. */
export interface Viewer {
  userId: string;
  role: Role;
  /** What their role in the team allows. Empty for everyone outside the team. */
  permissions: ReadonlySet<PermissionKey>;
  /** The people whose work is theirs too, themselves included. Null: everyone's. */
  team: readonly string[] | null;
}

/** What has to be loaded with an account for `viewerOf`. */
export const viewerInclude = () => ({
  model: Recruiter,
  as: "recruiterProfile",
  attributes: ["id", "role_id"],
  include: [{ model: TeamRole, as: "teamRole" }],
});

/** Someone and everybody below them, however far down. */
export const teamBelow = async (userId: string): Promise<string[]> => {
  // UNION leaves out who was found before, so this ends even if the line ran in a circle.
  const rows = await sequelize.query<{ id: string }>(
    `WITH RECURSIVE line(id) AS (
       SELECT user_id FROM recruiters WHERE user_id = :userId
       UNION
       SELECT recruiters.user_id FROM recruiters JOIN line ON recruiters.manager_id = line.id
     ) SELECT id FROM line`,
    { replacements: { userId }, type: QueryTypes.SELECT },
  );
  return rows.map(({ id }) => id);
};

/** Load the account with viewerInclude. */
export const viewerOf = async (user: User): Promise<Viewer> => {
  const { id: userId, role } = user;
  const nobody: Viewer = { userId, role, permissions: new Set(), team: [userId] };
  if (role !== "recruiter") return nobody;
  const teamRole = user.recruiterProfile?.teamRole ?? (await TeamRole.findOne({ where: { is_default: true } }));
  if (!teamRole) return nobody;
  return {
    ...nobody,
    permissions: new Set(teamRole.permissions as PermissionKey[]),
    team: teamRole.reach === "all" ? null : teamRole.reach === "team" ? await teamBelow(userId) : [userId],
  };
};

/** The same for someone who isn't here right now, or null when their account is closed. */
export const findViewer = async (userId: string): Promise<Viewer | null> => {
  const user = await User.findByPk(userId, { attributes: ["id", "role", "status"], include: [viewerInclude()] });
  return user?.status === "active" ? viewerOf(user) : null;
};

/** Whether the work of any of these people is this person's too. */
export const covers = ({ team }: Viewer, ...people: (string | null | undefined)[]): boolean =>
  team === null || people.some((id) => !!id && team.includes(id));

/** The same as a query condition: records where one of these columns names somebody they cover. */
export const coveredBy = ({ team }: Viewer, ...columns: string[]) =>
  team === null ? {} : { [Op.or]: columns.map((column) => ({ [column]: team })) };
