import type { Viewer } from "../access/viewer";
import { remember } from "../ai/settings";
import { usedBy } from "../ai/limits";
import { AiKey, Company, Department, Recruiter, sequelize, User } from "../models";
import { createError } from "../utils/appError";
import { userNames } from "../utils/userNames";
import { ADMINISTRATOR, roleIn } from "./companies";
import { moveRecords } from "./companyRecords";

/*
 * The companies that use the app, for whoever runs it. Of another company's AI
 * they see whether it has a key of its own, and what ours cost. Never a key, a
 * model or a limit: those are up to that company.
 */

interface Member {
  id: string;
  name: string;
  email: string;
  is_active: boolean;
}

const peopleIn = async (companyId?: string): Promise<(Member & { company_id: string })[]> => {
  const people = await Recruiter.findAll({
    where: companyId ? { company_id: companyId } : {},
    attributes: ["user_id", "company_id", "first_name", "last_name"],
    // Whoever never confirmed their address isn't here yet.
    include: [{ model: User, as: "user", attributes: ["email", "status"], where: { email_verified: true } }],
    order: [["created_at", "ASC"]],
  });
  return people.map(({ user_id, company_id, first_name, last_name, user }) => ({
    id: user_id,
    company_id: company_id!,
    name: [first_name, last_name].filter(Boolean).join(" ") || user!.email!,
    email: user!.email!,
    is_active: user!.status === "active",
  }));
};

export const listCompanies = async () => {
  const [companies, people, keys] = await Promise.all([
    Company.findAll({
      order: [
        ["is_host", "DESC"],
        ["name", "ASC"],
      ],
    }),
    peopleIn(),
    AiKey.findAll({ attributes: ["company_id"] }),
  ]);
  const withOwnKey = new Set(keys.map(({ company_id }) => company_id));
  const listed = await Promise.all(
    companies.map(async (company) => {
      const members = people.filter(({ company_id }) => company_id === company.id);
      const owner = members.find(({ id }) => id === company.owner_id);
      return {
        id: company.id,
        name: company.name,
        is_host: company.is_host,
        created_at: company.created_at,
        owner: owner ? { id: owner.id, name: owner.name, is_active: owner.is_active } : null,
        people: members.map(({ company_id: _company, ...member }) => member),
        has_own_key: withOwnKey.has(company.id),
        may_use_our_key: company.may_use_our_key,
        our_key_limit: company.our_key_limit,
        our_key_cost: (await usedBy(company)).our_key,
      };
    }),
  );
  // One that everyone has left has nothing left to look after.
  return listed.filter(({ people: members, is_host }) => is_host || members.length > 0);
};

const findCompany = async (id: string) => {
  const company = await Company.findByPk(id);
  if (!company) throw createError("This company no longer exists", 404);
  return company;
};

export interface CompanyEdit {
  name: string;
  owner_id: string | null;
  may_use_our_key: boolean;
  our_key_limit: number | null;
}

export const changeCompany = async (viewer: Viewer, id: string, edit: CompanyEdit) => {
  const company = await findCompany(id);
  if (edit.owner_id && edit.owner_id !== company.owner_id) {
    const owner = (await peopleIn(id)).find((one) => one.id === edit.owner_id);
    if (!owner?.is_active) throw createError("The owner has to be an active person of this company", 409);
  }
  if (edit.may_use_our_key && !company.is_host && (await AiKey.count({ where: { company_id: id } })) > 0) {
    throw createError("This company has an API key of its own, so it doesn't use ours", 409);
  }
  const before = { ...company.get() };
  await company.update(edit);
  if (!company.is_host && edit.owner_id && edit.owner_id !== before.owner_id) {
    // Whoever owns a company decides about everything in it.
    const { id: role_id } = await roleIn(id, ADMINISTRATOR);
    await Recruiter.update({ role_id }, { where: { user_id: edit.owner_id } });
  }
  // The company itself can read there what was changed about its AI.
  if (before.owner_id !== edit.owner_id && edit.owner_id) {
    const name = (await userNames([edit.owner_id])).get(edit.owner_id);
    await remember(id, viewer, `made ${name} the owner of the company`);
  }
  const limit = edit.our_key_limit === null ? "" : `, up to $${edit.our_key_limit} a month`;
  const isSame = before.may_use_our_key === edit.may_use_our_key && before.our_key_limit === edit.our_key_limit;
  if (!isSame) {
    const text = edit.may_use_our_key
      ? `allowed the AI of The Next Hire${limit}`
      : "ended the use of the AI of The Next Hire";
    await remember(id, viewer, text);
  }
};

/** Moves someone to another company, such as a colleague who signed up instead of using their invitation. */
export const movePerson = async (viewer: Viewer, companyId: string, userId: string) => {
  const company = await findCompany(companyId);
  const person = await Recruiter.findOne({ where: { user_id: userId } });
  if (!person) throw createError("This person isn't in the team", 404);
  if (person.company_id === companyId) throw createError(`They already belong to ${company.name}`, 409);
  if (userId === viewer.userId) throw createError("You can't move yourself. Ask another administrator to do it", 403);
  const old = person.company_id ? await Company.findByPk(person.company_id) : null;
  const others = old ? (await peopleIn(old.id)).filter(({ id }) => id !== userId) : [];
  if (old?.owner_id === userId && others.some((one) => one.is_active)) {
    throw createError(`They own ${old.name}. Choose another owner for it first`, 409);
  }
  // Whoever had a company of their own decided about everything there. Here they start like everybody else.
  const { id: role_id } = await roleIn(companyId);
  await sequelize.transaction(async (transaction) => {
    if (old?.owner_id === userId) await old.update({ owner_id: null }, { transaction });
    await Recruiter.update({ manager_id: null }, { where: { manager_id: userId }, transaction });
    await Department.update({ head_id: null }, { where: { head_id: userId }, transaction });
    await person.update({ company_id: companyId, role_id, department_id: null, manager_id: null }, { transaction });
    // Nobody is left there who could look after what they had, so they bring it along.
    if (old && !old.is_host && others.length === 0) await moveRecords(old.id, companyId, transaction);
  });
};
