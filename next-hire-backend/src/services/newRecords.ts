import bcrypt from "bcrypt";
import crypto from "crypto";
import type { CreationAttributes, Transaction } from "sequelize";
import { createError } from "../middleware/errorHandler";
import { BusinessPartner, Candidate, Job, sequelize, User } from "../models";
import { DEFAULT_COUNTRY } from "../utils/country";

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

  // The Client dropdown sends business_partner_id; company_name (used by
  // every other job listing/display) is kept in sync from the partner's
  // name rather than trusted from the client, so the two can never drift.
  if (given.business_partner_id) {
    const client = await BusinessPartner.findByPk(given.business_partner_id, { transaction });
    if (!client) throw createError("Selected client was not found", 400);
    details.company_name = client.name;
  }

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
  if (await User.findOne({ where: { email }, attributes: ["id"], transaction: outer })) {
    throw createError("A user with this email already exists", 409);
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
