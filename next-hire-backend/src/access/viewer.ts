import { Op, QueryTypes } from "sequelize";
import { Company, Recruiter, sequelize, TeamRole, User } from "../models";
import { acrossCompanies, inCompany, type CompanyScope } from "../config/company";
import { companyFor, companyOf } from "../services/companies";
import { PERMISSION_KEYS, type PermissionKey } from "./permissionList";

export type Role = User["role"];

/** Whoever asks for something, with all that decides what they get. */
export interface Viewer {
  userId: string;
  role: Role;
  /** What their role in the team allows. Empty for everyone outside the team. */
  permissions: ReadonlySet<PermissionKey>;
  /** The role that always allows everything. */
  isAdministrator: boolean;
  /** The company they belong to. Null for everyone outside the team. */
  company: Pick<Company, "id" | "name" | "is_host" | "country"> | null;
  /** The people whose work is theirs too, themselves included. Null: everyone's. */
  team: readonly string[] | null;
  /** Confidential jobs that others are working on. To this person they don't exist. */
  hiddenJobs: ReadonlySet<string>;
  /** Jobs whose team they, or somebody they cover, were added to. */
  joinedJobs: ReadonlySet<string>;
}

/** What has to be loaded with an account for `viewerOf`. */
export const viewerInclude = () => ({
  model: Recruiter,
  as: "recruiterProfile",
  attributes: ["id", "user_id", "role_id", "company_id", "company_name", "first_name", "last_name"],
  include: [
    { model: TeamRole, as: "teamRole" },
    { model: Company, as: "company" },
  ],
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

/** Who may know of a confidential job: whoever is on it, or takes part in it from outside. */
const KNOWS_JOB: Partial<Record<Role, string>> = {
  recruiter: `:userId IN (created_by, assigned_to, primary_recruiter_id, account_manager_id)
    OR id IN (SELECT job_id FROM job_team_members WHERE user_id = :userId)`,
  candidate: `id IN (SELECT submissions.job_id FROM submissions
    JOIN candidates ON candidates.id = submissions.candidate_id WHERE candidates.user_id = :userId)`,
  vendor: "id IN (SELECT job_id FROM submissions WHERE submitted_by = :userId)",
};

const findIds = async (query: string, replacements: Record<string, unknown>): Promise<Set<string>> => {
  const rows = await sequelize.query<{ id: string }>(query, { replacements, type: QueryTypes.SELECT });
  return new Set(rows.map(({ id }) => id));
};

const findHiddenJobs = async (userId: string, role: Role, company: Company | null): Promise<Set<string>> => {
  const known = KNOWS_JOB[role];
  if (!known) return new Set();
  const isTheirs = company ? "company_id = :companyId AND" : "";
  // An empty column makes the comparison unknown instead of false, and an unknown one counts as "not on it".
  return findIds(`SELECT id FROM jobs WHERE ${isTheirs} is_confidential AND NOT COALESCE((${known}), FALSE)`, {
    userId,
    companyId: company?.id,
  });
};

const findJoinedJobs = (team: readonly string[]) =>
  findIds("SELECT DISTINCT job_id AS id FROM job_team_members WHERE user_id IN (:team)", { team });

/**
 * What someone's role allows, and what follows from their company: whoever
 * signed it up looks after its AI, and only the company that runs the app sees
 * the others.
 */
const permissionsOf = (userId: string, role: TeamRole | null, company: Company | null): Set<PermissionKey> => {
  // An administrator also has those that came with an update after the role was made.
  const permissions = new Set(
    role?.is_administrator ? PERMISSION_KEYS : ((role?.permissions ?? []) as PermissionKey[]),
  );
  if (company && !company.is_host && company.owner_id === userId) permissions.add("ai.manage");
  if (!company?.is_host) permissions.delete("companies.manage");
  return permissions;
};

/** Without a company, someone of the team sees nothing at all. */
const NO_COMPANY: CompanyScope = { id: "00000000-0000-0000-0000-000000000000", is_host: false };

/** The company whose records this person's work is about. Null: other rules say what they reach. */
const companyScopeOf = ({ role, company }: Pick<Viewer, "role" | "company">): CompanyScope | null =>
  role === "recruiter" ? (company ?? NO_COMPANY) : null;

/** Runs something for whoever asks, on the records of their company. */
export const inCompanyOf = <Result>(viewer: Pick<Viewer, "role" | "company"> | null | undefined, work: () => Result) =>
  inCompany(viewer && companyScopeOf(viewer), work);

/** The same for what somebody's events do while they aren't here, also once their account is closed. */
export const inCompanyOfUser = async <Result>(userId: string, work: () => Promise<Result>): Promise<Result> =>
  inCompanyOf({ role: "recruiter", company: await companyOf(userId) }, work);

const readViewer = async (user: User, company: Company | null): Promise<Viewer> => {
  const { id: userId, role } = user;
  const teamRole =
    role === "recruiter"
      ? (user.recruiterProfile?.teamRole ?? (await TeamRole.findOne({ where: { is_default: true } })))
      : null;
  const team = teamRole?.reach === "all" ? null : teamRole?.reach === "team" ? await teamBelow(userId) : [userId];
  const [hiddenJobs, joinedJobs] = await Promise.all([
    teamRole?.is_administrator ? new Set<string>() : findHiddenJobs(userId, role, company),
    // Whoever sees everyone's work sees these anyway.
    teamRole && team ? findJoinedJobs(team) : new Set<string>(),
  ]);
  return {
    userId,
    role,
    isAdministrator: !!teamRole?.is_administrator,
    permissions: permissionsOf(userId, teamRole, company),
    company,
    team,
    hiddenJobs,
    joinedJobs,
  };
};

/** Load the account with viewerInclude. */
export const viewerOf = async (user: User): Promise<Viewer> => {
  const { role, recruiterProfile } = user;
  const company = role === "recruiter" && recruiterProfile ? await companyFor(recruiterProfile) : null;
  return inCompanyOf({ role, company }, () => readViewer(user, company));
};

/** The same for someone who isn't here right now, or null when their account is closed. */
export const findViewer = async (userId: string): Promise<Viewer | null> => {
  // It can be about someone of another company, such as whoever looks after its AI.
  const user = await acrossCompanies(() =>
    User.findByPk(userId, { attributes: ["id", "role", "status"], include: [viewerInclude()] }),
  );
  return user?.status === "active" ? viewerOf(user) : null;
};

/** Whether the work of any of these people is this person's too. */
export const covers = ({ team }: Viewer, ...people: (string | null | undefined)[]): boolean =>
  team === null || people.some((id) => !!id && team.includes(id));

/** The same as a query condition: records where one of these columns names somebody they cover. */
export const coveredBy = ({ team }: Viewer, ...columns: string[]) =>
  team === null ? {} : { [Op.or]: columns.map((column) => ({ [column]: team })) };

/**
 * Whether the company of this person looks after a candidate: it added them, or
 * they signed up themselves and it runs the app. Others who know them, because
 * they applied to one of their jobs, only read the profile.
 */
export const looksAfterCandidate = ({ company }: Viewer, { company_id }: { company_id?: string | null }): boolean =>
  company_id ? company_id === company?.id : !!company?.is_host;

/** The same as a query condition. */
export const lookedAfterBy = ({ company }: Viewer) => ({
  company_id: company?.is_host ? { [Op.or]: [company.id, null] } : (company?.id ?? null),
});

/** Of records with a job: those of a job this person may know of, and those that name them in one of these columns. */
export const knownTo = ({ userId, hiddenJobs }: Viewer, jobColumn: string, ...columns: string[]) =>
  hiddenJobs.size === 0
    ? {}
    : {
        [Op.or]: [
          { [jobColumn]: { [Op.is]: null } },
          { [jobColumn]: { [Op.notIn]: [...hiddenJobs] } },
          ...columns.map((column) => ({ [column]: userId })),
        ],
      };
