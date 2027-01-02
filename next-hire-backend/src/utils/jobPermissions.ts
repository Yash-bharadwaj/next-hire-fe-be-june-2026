import { literal, Op, type WhereOptions } from "sequelize";
import { sequelize } from "../config/database";
import { coveredBy, covers, knownTo, type Viewer } from "../access/viewer";
import { createError } from "../middleware/errorHandler";
import { CLOSED_SUBMISSION_STATUSES } from "../models/Submission";

/** The people on a job, all of whom may manage it. */
export const JOB_STAFF_FIELDS = ["created_by", "assigned_to", "primary_recruiter_id", "account_manager_id"] as const;

interface JobStaffFields {
  id?: string;
  created_by?: string;
  assigned_to?: string | null;
  primary_recruiter_id?: string | null;
  account_manager_id?: string | null;
}

/** Whether this person may know that the job exists. A confidential one is only for the people on it. */
export const knowsJob = (job: { id?: string }, viewer?: Viewer): boolean =>
  !!viewer && !!job.id && !viewer.hiddenJobs.has(job.id);

/** Whether this person, or someone whose work they cover, works on the job and so may manage it and its submissions. */
export const isJobStaff = (job: JobStaffFields | null | undefined, viewer?: Viewer): boolean =>
  !!job &&
  !!viewer &&
  knowsJob(job, viewer) &&
  (viewer.joinedJobs.has(job.id!) || covers(viewer, ...JOB_STAFF_FIELDS.map((field) => job[field])));

/** Who a job belongs to. Only its creator and assignee can delete it or hand it to someone else. */
export const isJobOwner = (job: JobStaffFields, viewer?: Viewer): boolean =>
  !!viewer && knowsJob(job, viewer) && covers(viewer, job.created_by, job.assigned_to);

/** Who may make a job confidential or open it again: whoever is on it themselves, or an administrator. */
export const mayHideJob = (job: JobStaffFields, viewer: Viewer): boolean =>
  viewer.isAdministrator || JOB_STAFF_FIELDS.some((field) => job[field] === viewer.userId);

/** Refuses an edit that hands the job to someone else, unless its owner does it. */
export const assertMayAssignJob = (job: JobStaffFields, viewer: Viewer | undefined, assignedTo?: string | null) => {
  if (assignedTo === undefined || (assignedTo || null) === (job.assigned_to || null)) return;
  if (!isJobOwner(job, viewer)) {
    throw createError("Only the person who created this job or is assigned to it can assign it to someone else", 403);
  }
};

/** Records of jobs with somebody this person covers on them. The prefix leads to the job from another record. */
const staffedBy = (viewer: Viewer, prefix: string, ...others: string[]) => {
  const at = (field: string) => (prefix ? `$${prefix}.${field}$` : field);
  const covered = coveredBy(viewer, ...others, ...JOB_STAFF_FIELDS.map(at));
  return viewer.joinedJobs.size > 0 ? { [Op.or]: [covered, { [at("id")]: [...viewer.joinedJobs] }] } : covered;
};

/** The same rule as isJobStaff, as a query condition for lists and counts. */
export const jobStaffScope = (viewer: Viewer) => ({
  [Op.and]: [staffedBy(viewer, ""), knownTo(viewer, "id")],
});

/** Interviews a recruiter can see: those they hold, and those for their jobs. Needs the submission and its job. */
export const interviewScope = (viewer: Viewer) => ({
  [Op.and]: [
    staffedBy(viewer, "submission.job", "interviewer_id"),
    knownTo(viewer, "$submission.job.id$", "interviewer_id"),
  ],
});

/** Placements this person sees: their own, and those of the people they cover. */
export const placementScope = (viewer: Viewer) => ({
  [Op.and]: [coveredBy(viewer, "recruiter_id"), knownTo(viewer, "job_id", "recruiter_id")],
});

/** Tasks about a job this person may know of, and their own. */
export const knownTasks = (viewer: Viewer): WhereOptions => {
  const { userId, hiddenJobs } = viewer;
  if (hiddenJobs.size === 0) return {};
  const mine = ["assigned_to", "created_by"];
  const jobs = [...hiddenJobs].map((id) => sequelize.escape(id)).join(", ");
  const submissions = literal(`(SELECT id FROM submissions WHERE job_id IN (${jobs}))`);
  return {
    [Op.and]: [
      knownTo(viewer, "job_id", ...mine),
      {
        [Op.or]: [
          { submission_id: { [Op.is]: null } },
          { submission_id: { [Op.notIn]: submissions } },
          ...mine.map((column) => ({ [column]: userId })),
        ],
      },
    ],
  };
};

/** Tasks this person sees: their own, and those of the people they cover. */
export const taskScope = (viewer: Viewer) => ({
  [Op.and]: [coveredBy(viewer, "assigned_to", "created_by"), knownTasks(viewer)],
});

// A deadline is a day, stored as its first moment in UTC. That day is over
// everywhere on earth 36 hours later, so nobody loses part of their last day.
const LAST_DAY_MS = 36 * 60 * 60 * 1000;

/** Whether the last day to apply is over. */
export const isPastDeadline = (deadline?: Date | string | null): boolean =>
  !!deadline && Date.now() > new Date(deadline).getTime() + LAST_DAY_MS;

/** Jobs that take applications: published, and not past their deadline. */
export const openJobScope = () => ({
  status: "active",
  is_confidential: false,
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

/** Applications nobody has looked at yet. */
export const awaitingReviewScope = () => ({
  reviewed_at: { [Op.is]: null },
  status: { [Op.notIn]: CLOSED_SUBMISSION_STATUSES },
});
