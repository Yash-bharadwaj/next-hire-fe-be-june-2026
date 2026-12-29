import { DataTypes, literal, Op, type Model, type ModelStatic, type WhereOptions } from "sequelize";
import { currentCompany, type CompanyScope } from "../config/company";
import { sequelize } from "../config/database";

/*
 * Companies share the tables, but never see each other's records. Nobody has to
 * think of that when writing a query: while something is done for a company
 * (see config/company.ts), each query on the models below gets a condition that
 * leaves only what is theirs. So a record of another company doesn't exist, and
 * a list, a count or a change of many rows can't reach it.
 *
 * SQL that is written by hand passes by this. It has to use `ownedSql` itself.
 */

const idOf = ({ id }: CompanyScope) => sequelize.escape(id);

/** The ids of what a company owns, as queries for `IN (...)`. */
export const ownedSql = {
  jobs: (company: CompanyScope) => `SELECT id FROM jobs WHERE company_id = ${idOf(company)}`,
  people: (company: CompanyScope) => `SELECT user_id FROM recruiters WHERE company_id = ${idOf(company)}`,
  /**
   * Those they added themselves, and those who applied or were put forward for
   * one of their jobs. Whoever signed up on their own is found by whoever runs
   * the app.
   */
  candidates: (company: CompanyScope) =>
    `SELECT candidates.id FROM candidates WHERE candidates.company_id = ${idOf(company)}
     ${company.is_host ? "OR (candidates.company_id IS NULL AND candidates.created_by = candidates.user_id)" : ""}
     UNION SELECT submissions.candidate_id FROM submissions
     JOIN jobs ON jobs.id = submissions.job_id WHERE jobs.company_id = ${idOf(company)}`,
};

const within = (sql: string) => ({ [Op.in]: literal(`(${sql})`) });

type Owned = (company: CompanyScope) => WhereOptions;

export const byCompany: Owned = ({ id }) => ({ company_id: id });
export const byJob: Owned = (company) => ({ job_id: within(ownedSql.jobs(company)) });
export const byInterviewedJob: Owned = (company) => ({
  submission_id: within(`SELECT id FROM submissions WHERE job_id IN (${ownedSql.jobs(company)})`),
});
export const byClient: Owned = (company) => ({
  business_partner_id: within(`SELECT id FROM business_partners WHERE company_id = ${idOf(company)}`),
});
/** What an agent of one of them said. */
export const byAgent: Owned = (company) => ({
  agent_id: within(`SELECT id FROM automation_templates WHERE created_by IN (${ownedSql.people(company)})`),
});
/** What one of them made, or is about. */
export const byPeople =
  (...columns: string[]): Owned =>
  (company) => ({ [Op.or]: columns.map((column) => ({ [column]: within(ownedSql.people(company)) })) });
export const byCandidate =
  (column: string): Owned =>
  (company) => ({ [column]: within(ownedSql.candidates(company)) });
/** What nobody of another company asked, such as a question of a candidate, is for whoever runs the app. */
export const byReporter: Owned = (company) =>
  company.is_host
    ? { reporter_id: { [Op.notIn]: literal(`(SELECT user_id FROM recruiters WHERE company_id <> ${idOf(company)})`) } }
    : { reporter_id: within(ownedSql.people(company)) };

/** What a query has when Sequelize asks a model for its scope: a query itself, or a model joined to another. */
interface Asked {
  where?: WhereOptions;
  required?: boolean;
  association?: unknown;
  parent?: { model?: ModelStatic<Model> };
}
type Scoping = ModelStatic<Model> & { _injectScope: (asked: Asked) => void };

/** Models of which every record belongs to one company, and so does all that it leads to. */
const exclusive = new Set<string>();

/**
 * Keeps the records of this model to their company. It takes the one place of
 * Sequelize that all queries come through: reading, counting, joining, and
 * changing or deleting many at once.
 */
export const keepToCompany = (
  model: ModelStatic<Model>,
  ownedBy: Owned,
  { isShared = false }: { isShared?: boolean } = {},
) => {
  if (!isShared) exclusive.add(model.name);
  const scoping = model as Scoping;
  const addScope = scoping._injectScope;
  scoping._injectScope = function (this: Scoping, asked: Asked) {
    addScope.call(this, asked);
    const company = currentCompany();
    if (!company) return;
    // What a record of theirs leads to is theirs as well. A candidate can lead to jobs of others.
    if (asked.association && exclusive.has(asked.parent?.model?.name ?? "")) return;
    // Joined without a condition: whoever has none is still in the list.
    if (asked.association) asked.required ??= !!asked.where;
    const own = ownedBy(company);
    asked.where = asked.where ? { [Op.and]: [asked.where, own] } : own;
  };
};

/** What is made for a company belongs to it from the start. */
export const belongsToCompany = (model: ModelStatic<Model>) => {
  const claim = (record: Model) => {
    const company = currentCompany();
    if (company && !record.get("company_id")) record.set("company_id", company.id);
  };
  // Not `beforeValidate`, which an update of many rows goes through as well.
  model.addHook("beforeCreate", claim);
  model.addHook("beforeBulkCreate", (records: Model[]) => records.forEach(claim));
};

/** The column of those that name their company themselves. */
export const companyColumn = () => ({
  type: DataTypes.UUID,
  allowNull: true,
  references: { model: "companies", key: "id" },
});
