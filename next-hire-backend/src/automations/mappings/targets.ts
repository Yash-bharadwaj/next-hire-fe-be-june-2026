import type { ValidationChain } from "express-validator";
import type { Model, Transaction } from "sequelize";
import { editableFields } from "../../access/fields";
import type { RuleName } from "../../access/rules";
import { Candidate, User } from "../../models";
import { assertFreeClientNumber, jobWithClientNumber } from "../../services/jobTerms";
import { findCountry } from "../../services/locationService";
import { createCandidateFor, createJobFor } from "../../services/newRecords";
import { newCandidateRules, newJobRules } from "../../validation/newRecords";
import { findField, MODULES, typeOf, type ModuleField, type ModuleKey } from "../catalogue";

/** A field of ours that data from outside can fill. */
export interface TargetField extends Pick<ModuleField, "name" | "label" | "type" | "options"> {
  isRequired?: boolean;
  /** What a new record gets when there is nothing to put here. */
  usual?: string;
  hint?: string;
  longest?: number;
}

export interface Target {
  module: ModuleKey;
  label: string;
  fields: TargetField[];
  /** What a new record must meet: the same as in the app's own form. */
  rules: ValidationChain[];
  /** What someone needs to add such a record. */
  addRule: RuleName;
  create: (
    userId: string,
    values: Record<string, unknown>,
    extra: { password?: string; transaction: Transaction },
  ) => Promise<Model>;
  /** Changes one that came from the same place before. Left out: it stays as it is. */
  update?: (record: Model, values: Record<string, unknown>, transaction: Transaction) => Promise<unknown>;
  /** Works out the values that depend on each other, before they are checked. */
  finish?: (values: Record<string, unknown>) => Promise<Record<string, unknown>>;
  /** One of ours that has nothing to do with this mapping, but is the same person or job. It stays as it is. */
  findSame?: (
    values: Record<string, unknown>,
  ) => Promise<{ id: string } | { problem: { label: string; text: string } } | undefined>;
}

type About = Partial<Omit<TargetField, "name">>;

const fieldsFor = (module: ModuleKey, about: Record<string, About>): TargetField[] =>
  Object.entries(about).map(([name, more]) => {
    const known = findField(module, `${module}.${name}`);
    // One with a type of its own is no column, but says how to read another.
    const type = known ?? (more.type ? { type: more.type } : typeOf(MODULES[module].model, name));
    return {
      name,
      label: known?.label ?? name,
      type: type.type,
      ...(type.options && { options: type.options }),
      ...more,
    };
  });

/** The app keeps salaries per year, and remembers whether the job named them by the month. */
const IN_A_YEAR: Record<string, number> = { year: 1, month: 12, week: 52, day: 260, hour: 2080 };

const perYear = ({ salary_period, ...values }: Record<string, unknown>) => {
  const times = IN_A_YEAR[String(salary_period)] ?? 1;
  const salaries = ["salary_min", "salary_max"].filter((name) => typeof values[name] === "number");
  return {
    ...values,
    ...Object.fromEntries(salaries.map((name) => [name, Number(values[name]) * times])),
    ...(salaries.length > 0 && { salary_period: salary_period === "month" ? "month" : "year" }),
  };
};

/** "Pune, India" says in which country the job is, and so in which money it is most likely paid. */
const withCountry = async (values: Record<string, unknown>) => {
  const place = String(
    values.country ??
      String(values.location ?? "")
        .split(",")
        .at(-1),
  );
  // Two letters at the end of a place can also be a state, as in "San Francisco, CA".
  const found = values.country || place.trim().length > 2 ? await findCountry(place) : undefined;
  const isPaid = values.salary_min !== undefined || values.salary_max !== undefined;
  return {
    ...values,
    ...(found && { country: found.name }),
    // Also without a salary, so that one that is added later starts with the right money.
    ...((isPaid || found) && !values.salary_currency && { salary_currency: found?.currency ?? "USD" }),
  };
};

/** What data from outside can become. A further kind of record is added here. */
export const TARGETS: Partial<Record<ModuleKey, Target>> = {
  job: {
    module: "job",
    label: "Jobs",
    rules: newJobRules,
    addRule: "job.create",
    finish: (values) => withCountry(perYear(values)),
    fields: fieldsFor("job", {
      title: { isRequired: true, longest: 200 },
      description: { isRequired: true, label: "Description", hint: "Only your team sees this one." },
      external_description: {
        label: "Description for Candidates",
        hint: "Candidates and vendors see only this one. It can be the same field.",
      },
      company_name: { isRequired: true, longest: 255 },
      client_job_id: {
        longest: 100,
        hint: "The client's own number for the job. A job that has it already stays as it is.",
      },
      location: { isRequired: true, longest: 255 },
      job_type: { isRequired: true },
      status: { usual: "draft", hint: "Draft, when left empty, so that you can check it before others see it." },
      city: { longest: 255 },
      state: { longest: 255 },
      country: { longest: 255, hint: "Left empty, it is read from the end of the location, if it is there." },
      remote_work_allowed: {},
      required_skills: {},
      preferred_skills: {},
      experience_min: {},
      experience_max: {},
      education_requirements: { label: "Education", longest: 255 },
      salary_min: {},
      salary_max: {},
      salary_currency: { longest: 3, hint: "Three letters, such as INR. Left empty, it is that of the country." },
      salary_period: {
        label: "Salary Period",
        type: "choice",
        options: Object.keys(IN_A_YEAR),
        usual: "year",
        hint: "Salaries are kept per year. Others are worked out, with 2,080 hours or 260 days in a year.",
      },
      positions_available: { usual: "1" },
      priority: { usual: "medium" },
      work_schedule: { label: "Work Schedule" },
      start_date: {},
      end_date: { label: "End Date" },
      application_deadline: {},
    }),
    create: (userId, values, { transaction }) =>
      createJobFor(
        userId,
        { ...values, status: values.status ?? "draft", country: values.country ?? null },
        transaction,
      ),
    findSame: async ({ client_job_id }) => {
      const job = await jobWithClientNumber(client_job_id);
      return job ? { id: job.id } : undefined;
    },
    update: async (record, values, transaction) => {
      const except = record.get("id") as string;
      if (values.client_job_id) await assertFreeClientNumber(values.client_job_id, { except, transaction });
      return record.update(editableFields("job", values), { transaction });
    },
  },
  candidate: {
    module: "candidate",
    label: "Candidates",
    rules: newCandidateRules,
    addRule: "candidate.add",
    fields: fieldsFor("candidate", {
      first_name: { isRequired: true, longest: 100 },
      last_name: { longest: 100 },
      email: { isRequired: true, longest: 255, hint: "Whoever is here already with this address stays as they are." },
      phone: { longest: 255 },
      location: { longest: 255 },
      skills: {},
      experience_years: {},
      availability_status: { usual: "available" },
      current_salary: {},
      expected_salary: {},
      salary_currency: { longest: 3, hint: "Three letters, such as INR. US dollars, when left empty." },
      linkedin_url: { longest: 255 },
      bio: { label: "About Them" },
    }),
    // Their profile is theirs, so a later file doesn't change it.
    create: createCandidateFor,
    findSame: async ({ email }) => {
      if (!email) return undefined;
      const user = await User.findOne({ where: { email: String(email).toLowerCase() }, attributes: ["id"] });
      if (!user) return undefined;
      const candidate = await Candidate.findOne({ where: { user_id: user.id }, attributes: ["id"] });
      // Someone else's account, such as a colleague's or that of a candidate of another company, can't be taken.
      if (candidate) return { id: candidate.id };
      return { problem: { label: "Email", text: "This address already belongs to somebody else's account" } };
    },
  },
};

export const findTarget = (module: string): Target | undefined =>
  Object.values(TARGETS).find((target) => target.module === module);

export const IMPORTS = Object.values(TARGETS).map(({ module, label, fields }) => ({ module, label, fields }));
