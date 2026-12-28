import { Op, type Transaction } from "sequelize";
import { Department, Recruiter, sequelize, TeamRole, User } from "../../models";

export type MemberStatus = "invited" | "active" | "deactivated";

interface Named {
  id: string;
  name: string;
}

/** Someone in the team, as the app shows them. */
export interface Member {
  id: string;
  name: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  phone: string | null;
  job_title: string | null;
  profile_image_url: string | null;
  role: Named | null;
  department: Named | null;
  manager: Named | null;
  /** How many people are above them. 0: they report to nobody. Null once they have left. */
  level: number | null;
  /** How many report to them directly, and how many are below them in all. */
  reports: number;
  team_size: number;
  status: MemberStatus;
  last_login_at: Date | null;
  invite_expires_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

/** A profile together with its account and its role. */
/** Somebody in the team. They sign in, so there is always an email address. */
export type TeamRecord = Recruiter & { user: User & { email: string } };

const TEAM_INCLUDE = [
  {
    model: User,
    as: "user",
    attributes: [
      "id",
      "email",
      "status",
      "email_verified",
      "profile_image_url",
      "last_login_at",
      "created_at",
      "session_version",
    ],
  },
  { model: TeamRole, as: "teamRole" },
  { model: Department, as: "department", attributes: ["id", "name"] },
];

/** Someone who only began to sign up isn't in the team yet. */
const IN_THE_TEAM = {
  "$user.role$": "recruiter",
  [Op.or]: [{ "$user.email_verified$": true }, { invite_hash: { [Op.ne]: null } }],
};

export const statusOf = ({ user, invite_hash }: TeamRecord): MemberStatus => {
  if (user.status === "suspended") return "deactivated";
  return invite_hash ? "invited" : "active";
};

export const nameOf = ({ first_name, last_name, user }: TeamRecord) =>
  [first_name, last_name].filter(Boolean).join(" ") || user.email;

/** Everyone in the team, those who have left as well. */
export const loadTeam = async (transaction?: Transaction): Promise<TeamRecord[]> =>
  (await Recruiter.findAll({ where: IN_THE_TEAM, include: TEAM_INCLUDE, transaction })) as TeamRecord[];

/** Everyone from someone's manager up to the top, nearest first. */
export const lineAbove = (id: string, managerOf: ReadonlyMap<string, string | null | undefined>): string[] => {
  const line: string[] = [];
  for (let next = managerOf.get(id); next && next !== id && !line.includes(next); next = managerOf.get(next)) {
    line.push(next);
  }
  return line;
};

export const managersOf = (team: TeamRecord[]) =>
  new Map(team.map(({ user_id, manager_id }) => [user_id, manager_id] as const));

export const toMembers = (team: TeamRecord[]): Member[] => {
  const present = team.filter((one) => statusOf(one) !== "deactivated");
  const names = new Map(team.map((one) => [one.user_id, nameOf(one)]));
  const managerOf = managersOf(present);
  const reports = new Map<string, number>();
  const below = new Map<string, number>();
  const levels = new Map<string, number>();
  for (const { user_id, manager_id } of present) {
    const line = lineAbove(user_id, managerOf);
    levels.set(user_id, line.length);
    if (manager_id) reports.set(manager_id, (reports.get(manager_id) ?? 0) + 1);
    line.forEach((id) => below.set(id, (below.get(id) ?? 0) + 1));
  }
  const named = (one?: Named | null) => (one ? { id: one.id, name: one.name } : null);

  return team
    .map((one) => {
      const { user, user_id: id, manager_id } = one;
      return {
        id,
        name: names.get(id)!,
        first_name: one.first_name || null,
        last_name: one.last_name || null,
        email: user.email,
        phone: one.phone || null,
        job_title: one.job_title || null,
        profile_image_url: user.profile_image_url || null,
        role: named(one.teamRole),
        department: named(one.department),
        manager: manager_id && names.has(manager_id) ? { id: manager_id, name: names.get(manager_id)! } : null,
        level: levels.get(id) ?? null,
        reports: reports.get(id) ?? 0,
        team_size: below.get(id) ?? 0,
        status: statusOf(one),
        last_login_at: user.last_login_at ?? null,
        invite_expires_at: one.invite_expires_at ?? null,
        created_at: user.created_at,
        updated_at: one.updated_at,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
};

/** Any number that no other lock uses. */
const TEAM_LOCK = 7_260_024;

/**
 * Runs a change to the team while no other one runs. Two people who each move
 * the other's manager at the same moment could otherwise close a circle, and
 * two administrators could both remove the last one but themselves.
 */
export const changeTeam = <Result>(work: (transaction: Transaction) => Promise<Result>): Promise<Result> =>
  sequelize.transaction(async (transaction) => {
    if (sequelize.getDialect() === "postgres") {
      await sequelize.query(`SELECT pg_advisory_xact_lock(${TEAM_LOCK})`, { transaction });
    }
    return work(transaction);
  });
