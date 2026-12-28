import { Op, type Transaction } from "sequelize";
import { acrossCompanies } from "../config/company";
import { Company, Department, Recruiter, sequelize, TeamRole } from "../models";
import { ADMINISTRATOR, giveReadyRoles, hostCompany, roleIn } from "./companies";

/*
 * Until now all companies shared their records, and one set of roles. This
 * gives everything that was there before a company of its own. Whatever has one
 * stays as it is, so it can run again at any time.
 */

/** What names its company itself. The rest follows from these, see models/ownership.ts. */
const RECORDS = ["jobs", "business_partners", "candidates"];
const SETTINGS = ["team_roles", "departments"];

// By hand, because no record changes in a way that anyone should hear of, and the models would check each as if it did.
const run = (sql: string, replacements: Record<string, unknown> = {}, transaction?: Transaction) =>
  sequelize.query(sql, { replacements, transaction });

/** A record belongs to the company of whoever made it. */
const followTheirMakers = async () => {
  for (const table of RECORDS) {
    await run(
      `UPDATE ${table} SET company_id =
         (SELECT recruiters.company_id FROM recruiters WHERE recruiters.user_id = ${table}.created_by)
       WHERE company_id IS NULL
         AND created_by IN (SELECT user_id FROM recruiters WHERE company_id IS NOT NULL)`,
    );
  }
};

/** The rest is from before there were other companies. Only a candidate can have none: they signed up themselves. */
const leaveTheRestTo = async ({ id }: Company) => {
  for (const table of [...RECORDS, ...SETTINGS].filter((name) => name !== "candidates")) {
    await run(`UPDATE ${table} SET company_id = :id WHERE company_id IS NULL`, { id });
  }
};

/** Gives all that one company has to another. */
export const moveRecords = async (from: string, to: string, transaction: Transaction) => {
  for (const table of RECORDS) {
    await run(`UPDATE ${table} SET company_id = :to WHERE company_id = :from`, { from, to }, transaction);
  }
};

/** Whoever began a company decides about everything in it. The others keep a role like the one they have. */
const giveTheirOwnRoles = async (company: Company) => {
  if ((await TeamRole.count({ where: { company_id: company.id } })) === 0) await giveReadyRoles(company.id);
  const people = await Recruiter.findAll({
    where: { company_id: company.id },
    include: [
      { model: TeamRole, as: "teamRole" },
      { model: Department, as: "department" },
    ],
  });
  const colleagues = new Set(people.map(({ user_id }) => user_id));
  for (const person of people) {
    const { teamRole, department, manager_id, user_id } = person;
    const isOwner = user_id === company.owner_id;
    const like = isOwner ? ADMINISTRATOR : teamRole;
    await person.update(
      {
        ...(teamRole?.company_id !== company.id && { role_id: (await roleIn(company.id, like)).id }),
        ...(department && department.company_id !== company.id && { department_id: null }),
        ...(manager_id && !colleagues.has(manager_id) && { manager_id: null }),
      },
      { silent: true },
    );
  }
};

export const settleCompanies = () =>
  acrossCompanies(async () => {
    const host = await hostCompany();
    await followTheirMakers();
    await leaveTheRestTo(host);
    // A role comes with a company, and whoever only began to sign up has none yet.
    await Recruiter.update(
      { role_id: null },
      { where: { company_id: null, role_id: { [Op.ne]: null } }, silent: true },
    );
    const others = await Company.findAll({ where: { is_host: false } });
    for (const company of others) await giveTheirOwnRoles(company);
  });
