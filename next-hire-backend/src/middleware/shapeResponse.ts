import { NextFunction, Response } from "express";
import { isJobStaff, JOB_STAFF_FIELDS } from "../utils/jobPermissions";
import { sequelize } from "../config/database";
import { User } from "../models";
import { addPermissions } from "../access/permissions";
import { AuthRequest } from "./auth";
import { maySeePay, PAY_FIELDS } from "../access/payFields";
import { looksAfterCandidate } from "../access/viewer";

/** What the agency earns, thinks or charges. Only recruiters may see these, on a job only those working on it. */
const INTERNAL_FIELDS = new Set([
  "bill_rate_min",
  "bill_rate_max",
  "billing_rate",
  "commission_amount",
  "commission_percentage",
  "ai_score",
  "ai_reasoning",
  "ai_estimated_pay_min",
  "ai_estimated_pay_max",
  "ai_estimated_pay_currency",
  "ai_estimated_pay_basis",
  "ai_estimated_pay_rationale",
  "ai_estimated_pay_at",
  "performance_rating",
  "performance_notes",
  "clientContact",
  "client_contact_id",
]);

/** Notes and files kept on a job are for the team working on it. */
const INTERNAL_JOB_FIELDS = new Set(["notes_history", "attachments"]);

/**
 * Every name under which a record points to an account ("creator") or holds its
 * id ("created_by"), taken from the models so that a new one is covered too.
 * `user` is left out: it is the account behind a profile, which has its own rules.
 */
const accountNames = (() => {
  let names: { accounts: Set<string>; ids: Set<string> } | undefined;
  return () => {
    if (!names) {
      const links = Object.values(sequelize.models)
        .flatMap(({ associations }) => Object.values(associations))
        .filter(
          ({ associationType, target, as }) => associationType === "BelongsTo" && target === User && as !== "user",
        );
      names = {
        accounts: new Set(links.map(({ as }) => as)),
        // Notes and files keep the account that added them as `by`.
        ids: new Set(["by", ...links.map(({ foreignKey }) => foreignKey)]),
      };
    }
    return names;
  };
})();

const PROFILES = ["recruiterProfile", "vendorProfile", "candidateProfile"];
const NAME_FIELDS = ["first_name", "last_name", "company_name", "contact_person_name"];

const pick = (record: Record<string, unknown>, fields: string[]) =>
  Object.fromEntries(fields.filter((field) => field in record).map((field) => [field, record[field]]));

/** Someone's name and role, without their address or account. */
const nameOnly = (account: Record<string, unknown>) => ({
  ...pick(account, ["role"]),
  ...Object.fromEntries(
    Object.entries(pick(account, PROFILES)).map(([key, profile]) => [
      key,
      isPlainObject(profile) ? pick(profile, NAME_FIELDS) : profile,
    ]),
  ),
});

/** All that someone without an account gets of a job: what its public page and the job list show. */
const PUBLIC_JOB_FIELDS = new Set([
  "id",
  "job_id",
  "title",
  "external_description",
  "company_name",
  "location",
  "job_type",
  "remote_work_allowed",
  "salary_min",
  "salary_max",
  "salary_currency",
  "experience_min",
  "experience_max",
  "required_skills",
  "preferred_skills",
  "education_requirements",
  "positions_available",
  "submission_count",
  "status",
  "priority",
  "application_deadline",
  "deadline_passed",
  "created_at",
  "creator",
]);

/** How an interview went is for the team. A public note is the way to share it. */
const INTERNAL_INTERVIEW_FIELDS = new Set(["rating", "feedback"]);

/** The job form keeps these as "Label: value" lines in the external description. */
const INTERNAL_LINES = /^[ \t]*(Client Job ID|Client Contact|Payment Terms):.*$\n?/gim;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isJob = (record: Record<string, unknown>) => "vendor_eligible" in record || "job_type" in record;

const isInterview = (record: Record<string, unknown>) => "interview_type" in record;

const isCandidate = (record: Record<string, unknown>) => "availability_status" in record;

/** What the company of a candidate thinks of them, and which company that is, isn't for another one. */
const isAboutTheirCompany = (key: string, record: unknown, viewer: AuthRequest["user"]) =>
  isPlainObject(record) &&
  isCandidate(record) &&
  (key === "company_id" || (key === "rating" && !(viewer && looksAfterCandidate(viewer, record))));

/** A job this recruiter doesn't work on. One sent without all its staff can't be judged, so its route has to. */
const isSomeoneElsesJob = (record: unknown, viewer: AuthRequest["user"]) =>
  isPlainObject(record) &&
  isJob(record) &&
  JOB_STAFF_FIELDS.every((field) => field in record) &&
  !isJobStaff(record, viewer);

/** Leaves out of a response what this person may not see. */
const withoutInternalFields = (body: unknown, viewer: AuthRequest["user"]): string => {
  const isOutsider = !viewer || viewer.role === "candidate" || viewer.role === "vendor";
  const isViewer = (id: unknown) => !!viewer && id === viewer.userId;
  const accounts = accountNames();
  const hidesPay = !!viewer && !maySeePay(viewer);
  return JSON.stringify(body, function (this: unknown, key, value) {
    // A private note is for whoever wrote it, also among colleagues.
    if (key === "notes_history" && Array.isArray(value)) {
      value = value.filter((note) => !note?.isPrivate || (!!viewer && note.by === viewer.userId));
    }
    if (isAboutTheirCompany(key, this, viewer)) return undefined;
    if (hidesPay && PAY_FIELDS.has(key)) return undefined;
    if (viewer?.role === "recruiter" && !isSomeoneElsesJob(this, viewer)) return value;
    if (INTERNAL_FIELDS.has(key)) return undefined;
    if (isOutsider) {
      if (isPlainObject(this) && isJob(this)) {
        if (!viewer && !PUBLIC_JOB_FIELDS.has(key)) return undefined;
        // Shown as "Featured". That a job matters little is for the team.
        if (key === "priority" && value !== "high") return undefined;
      }
      if (key === "business_partner_id" || (accounts.ids.has(key) && !isViewer(value))) return undefined;
      if (accounts.accounts.has(key) && isPlainObject(value) && ![value.id, value.user_id].some(isViewer)) {
        // The placement page gives the recruiter's address, so that people who start a job can reach them.
        return key === "recruiter" ? { ...pick(value, ["email"]), ...nameOnly(value) } : nameOnly(value);
      }
    }
    // `description` is written for the team; `external_description` for everyone else.
    if (key === "description" && isPlainObject(this) && isJob(this)) return undefined;
    if (key === "external_description" && typeof value === "string") return value.replace(INTERNAL_LINES, "").trim();
    if (INTERNAL_JOB_FIELDS.has(key) && isPlainObject(this) && isJob(this)) return undefined;
    if (INTERNAL_INTERVIEW_FIELDS.has(key) && isPlainObject(this) && isInterview(this)) return undefined;
    // The client's name is on the job; its contacts and account details aren't.
    if (key === "client" && isPlainObject(value)) return pick(value, isOutsider ? ["name"] : ["id", "name"]);
    return value;
  });
};

/**
 * Applies to every API response, so a new endpoint can't leak these fields by
 * including a job, submission or placement and forgetting to trim it. Also
 * tells the app what this person may do with the records in it.
 */
export const shapeResponse = (req: AuthRequest, res: Response, next: NextFunction) => {
  const sendJson = res.json.bind(res);
  res.json = (body: unknown) => {
    if (!isPlainObject(body)) return sendJson(body);
    addPermissions(body, req.user)
      .then((answer) => res.type("json").send(withoutInternalFields(answer, req.user)))
      .catch(next);
    return res;
  };
  next();
};
