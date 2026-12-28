import bcrypt from "bcrypt";
import crypto from "crypto";
import type { CreationAttributes, Transaction } from "sequelize";
import { createError } from "../middleware/errorHandler";
import { Candidate, Job, sequelize, User } from "../models";
import { DEFAULT_COUNTRY } from "../utils/country";
import { followClient } from "./jobClient";

/**
 * The one way in which a recruiter's new jobs and candidates are made, from a
 * form or from a file. What comes in was checked by validation/newRecords.ts.
 */

const JOB_DETAILS = [
  "title",
  "description",
  "external_description",
  "company_name",
  "location",
  "city",
  "state",
  "job_type",
  "salary_min",
  "salary_max",
  "bill_rate_min",
  "bill_rate_max",
  "experience_min",
  "experience_max",
  "education_requirements",
  "max_submissions_allowed",
  "start_date",
  "end_date",
  "application_deadline",
] as const;

export const createJobFor = async (
  userId: string,
  input: Record<string, unknown>,
  transaction?: Transaction,
): Promise<Job> => {
  const given = input as Partial<CreationAttributes<Job>>;
  const details = Object.fromEntries(JOB_DETAILS.map((name) => [name, given[name]])) as typeof given;
  Object.assign(details, await followClient(given, {}, transaction));

  return Job.create(
    {
      ...details,
      business_partner_id: given.business_partner_id || undefined,
      client_contact_id: given.client_contact_id || undefined,
      // Null: it isn't known, and the usual one could be wrong.
      country: input.country === null ? null : given.country || DEFAULT_COUNTRY,
      salary_currency: given.salary_currency || "USD",
      required_skills: given.required_skills || [],
      preferred_skills: given.preferred_skills || [],
      work_schedule: given.work_schedule || undefined,
      priority: given.priority || "medium",
      positions_available: given.positions_available || 1,
      vendor_eligible: given.vendor_eligible !== false, // Default to true
      is_confidential: given.is_confidential === true,
      remote_work_allowed: given.remote_work_allowed || false,
      created_by: userId,
      primary_recruiter_id: given.primary_recruiter_id || undefined,
      account_manager_id: given.account_manager_id || undefined,
      // "Assigned To" defaults to the Primary Recruiter when not set
      // explicitly, falling back to whoever is creating the job.
      assigned_to: given.assigned_to || given.primary_recruiter_id || userId,
      status: given.status || "active", // Use provided status or default to active
    } as CreationAttributes<Job>,
    { transaction },
  );
};

/** For an account whose owner sets a password of their own later. */
export const unknownPassword = () => bcrypt.hash(crypto.randomBytes(24).toString("base64"), 12);

const CANDIDATE_DETAILS = [
  "first_name",
  "last_name",
  "phone",
  "location",
  "experience_years",
  "current_salary",
  "expected_salary",
  "salary_currency",
  "skills",
  "linkedin_url",
  "bio",
] as const;

/** For a candidate whom this company doesn't know yet: they signed up themselves, or another company added them. */
export const KNOWN_ELSEWHERE =
  "Someone with this email address already has an account. They appear in your list as soon as they apply to one of your jobs";

/**
 * A candidate with an account. It is active at once, so that they appear in
 * search results without going through OTP verification.
 */
export const createCandidateFor = async (
  userId: string,
  input: Record<string, unknown>,
  { password, transaction: outer }: { password?: string; transaction?: Transaction } = {},
): Promise<Candidate> => {
  const given = input as Partial<CreationAttributes<Candidate>>;
  const email = String(input.email).toLowerCase();
  const known = await User.findOne({ where: { email }, attributes: ["id", "role"], transaction: outer });
  if (known) {
    const isElsewhere =
      known.role === "candidate" && !(await Candidate.count({ where: { user_id: known.id }, transaction: outer }));
    throw createError(isElsewhere ? KNOWN_ELSEWHERE : "A user with this email already exists", 409);
  }
  const hashedPassword = password ?? (await unknownPassword());

  const create = async (transaction: Transaction) => {
    const user = await User.create(
      {
        email,
        password: hashedPassword,
        role: "candidate",
        status: "active",
        email_verified: true,
        email_verified_at: new Date(),
      },
      { transaction },
    );
    const details = Object.fromEntries(CANDIDATE_DETAILS.map((name) => [name, given[name]])) as typeof given;
    return Candidate.create(
      {
        ...details,
        user_id: user.id,
        created_by: userId,
        availability_status: given.availability_status || "available",
      },
      { transaction },
    );
  };
  return outer ? create(outer) : sequelize.transaction(create);
};
