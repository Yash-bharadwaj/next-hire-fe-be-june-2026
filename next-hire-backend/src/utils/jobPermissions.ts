import { literal, Op } from "sequelize";
import { sequelize } from "../config/database";
import { coveredBy, covers, type Viewer } from "../access/viewer";
import { createError } from "../middleware/errorHandler";

/** The people on a job, all of whom may manage it. */
export const JOB_STAFF_FIELDS = ["created_by", "assigned_to", "primary_recruiter_id", "account_manager_id"] as const;

interface JobStaffFields {
  created_by?: string;
  assigned_to?: string | null;
  primary_recruiter_id?: string | null;
  account_manager_id?: string | null;
}

/** Whether this person, or someone whose work they cover, works on the job and so may manage it and its submissions. */
export const isJobStaff = (job: JobStaffFields | null | undefined, viewer?: Viewer): boolean =>
  !!job && !!viewer && covers(viewer, ...JOB_STAFF_FIELDS.map((field) => job[field]));

/** Who a job belongs to. Only its creator and assignee can delete it or hand it to someone else. */
export const isJobOwner = (job: JobStaffFields, viewer?: Viewer): boolean =>
  !!viewer && covers(viewer, job.created_by, job.assigned_to);

/** Refuses an edit that hands the job to someone else, unless its owner does it. */
export const assertMayAssignJob = (job: JobStaffFields, viewer: Viewer | undefined, assignedTo?: string | null) => {
  if (assignedTo === undefined || (assignedTo || null) === (job.assigned_to || null)) return;
  if (!isJobOwner(job, viewer)) {
    throw createError("Only the person who created this job or is assigned to it can assign it to someone else", 403);
  }
};

/** The same rule as isJobStaff, as a query condition for lists and counts. */
export const jobStaffScope = (viewer: Viewer) => coveredBy(viewer, ...JOB_STAFF_FIELDS);

/** Interviews a recruiter can see: those they hold, and those for their jobs. Needs the submission and its job. */
export const interviewScope = (viewer: Viewer) =>
  coveredBy(viewer, "interviewer_id", ...JOB_STAFF_FIELDS.map((field) => `$submission.job.${field}$`));

// A deadline is a day, stored as its first moment in UTC. That day is over
// everywhere on earth 36 hours later, so nobody loses part of their last day.
const LAST_DAY_MS = 36 * 60 * 60 * 1000;

/** Whether the last day to apply is over. */
export const isPastDeadline = (deadline?: Date | string | null): boolean =>
  !!deadline && Date.now() > new Date(deadline).getTime() + LAST_DAY_MS;

/** Jobs that take applications: published, and not past their deadline. */
export const openJobScope = () => ({
  status: "active",
  application_deadline: { [Op.or]: [{ [Op.is]: null }, { [Op.gte]: new Date(Date.now() - LAST_DAY_MS) }] },
});

/** Jobs a vendor can work on. Shared by the vendor job board and its counts. */
export const vendorJobScope = () => ({ ...openJobScope(), vendor_eligible: true });

const QUIET_AFTER_DAYS = 14;

/** Active jobs where nothing has happened with any candidate for two weeks. */
export const quietJobScope = () => {
  const since = new Date(Date.now() - QUIET_AFTER_DAYS * 24 * 60 * 60 * 1000);
  return {
    status: "active",
    created_at: { [Op.lt]: since },
    id: { [Op.notIn]: literal(`(SELECT job_id FROM submissions WHERE updated_at >= ${sequelize.escape(since)})`) },
  };
};

export const CLOSED_SUBMISSION_STATUSES = ["hired", "rejected"];

/** Applications nobody has looked at yet. */
export const awaitingReviewScope = () => ({
  reviewed_at: { [Op.is]: null },
  status: { [Op.notIn]: CLOSED_SUBMISSION_STATUSES },
});
