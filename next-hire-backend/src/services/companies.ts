import type { Transaction } from "sequelize";
import { Company, Recruiter, sequelize, TeamChange } from "../models";
import { logger } from "../utils/logger";

/** The company that runs the app. */
export const hostCompany = (transaction?: Transaction) =>
  Company.findOne({ where: { is_host: true }, rejectOnEmpty: true, transaction });

const nameFor = ({ company_name, first_name, last_name }: Recruiter) => {
  const person = [first_name, last_name].filter(Boolean).join(" ");
  return (company_name?.trim() || (person ? `${person}'s Company` : "New Company")).slice(0, 120);
};

/** Whoever was invited belongs to the company of the one who invited them. */
const companyOfInviter = async (userId: string): Promise<string | null> => {
  const invited = await TeamChange.findOne({
    where: { user_id: userId, kind: "invited" },
    order: [["created_at", "DESC"]],
  });
  if (!invited?.actor_id) return null;
  return (await Recruiter.findOne({ where: { user_id: invited.actor_id } }))?.company_id ?? null;
};

/**
 * Gives someone without a company one: their inviter's, or a new one that is
 * theirs. A company is never found by its name, which anyone could type in.
 */
const giveCompany = async (person: Recruiter): Promise<Company | null> => {
  const known = await companyOfInviter(person.user_id);
  await sequelize.transaction(async (transaction) => {
    const company_id =
      known ?? (await Company.create({ name: nameFor(person), owner_id: person.user_id }, { transaction })).id;
    const [count] = await Recruiter.update({ company_id }, { where: { id: person.id, company_id: null }, transaction });
    // Two requests came at the same moment, and the other one was first.
    if (count === 0 && !known) await Company.destroy({ where: { id: company_id }, transaction });
    else if (!known) logger.info(`Company ${company_id} signed up`);
  });
  const { company } = await person.reload({ include: [{ model: Company, as: "company" }] });
  return company ?? null;
};

/** The company of a member of the team, given with their company if that is loaded. */
export const companyFor = async (person: Recruiter): Promise<Company | null> => person.company ?? giveCompany(person);

/** The company whose AI this person uses. Candidates and vendors have none. */
export const companyOf = async (userId: string): Promise<Company | null> => {
  const person = await Recruiter.findOne({ where: { user_id: userId }, include: [{ model: Company, as: "company" }] });
  return person && companyFor(person);
};

/** The day it is for a company, such as "2026-12-26". */
export const todayFor = ({ time_zone }: Pick<Company, "time_zone">, now = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: time_zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    now,
  );
