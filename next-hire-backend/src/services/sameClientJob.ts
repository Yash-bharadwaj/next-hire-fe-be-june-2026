import type { Viewer } from "../access/viewer";
import { Job, Recruiter, User } from "../models";
import { isJobStaff, JOB_STAFF_FIELDS, knowsJob } from "../utils/jobPermissions";
import { jobWithClientNumber } from "./jobTerms";

/** What tells somebody which job it is, and who works on it. */
const SHOWN = [
  "id",
  "job_id",
  "client_job_id",
  "title",
  "company_name",
  "location",
  "job_type",
  "status",
  "created_at",
  ...JOB_STAFF_FIELDS,
];

/**
 * Whether a job has this client's number already, and which one. Of a
 * confidential job, others learn only that there is one. Everyone else reads which
 * job it is, also when they don't work on it and so can't open it.
 */
export const sameClientJob = async (viewer: Viewer, number: unknown, except?: string) => {
  const found = await jobWithClientNumber(number, { except });
  if (!found) return { is_taken: false, may_open: false, job: null };
  if (!knowsJob(found, viewer)) return { is_taken: true, may_open: false, job: null };
  const job = await Job.findByPk(found.id, {
    attributes: SHOWN,
    include: [
      {
        model: User,
        as: "primaryRecruiter",
        attributes: ["id", "email"],
        include: [{ model: Recruiter, as: "recruiterProfile", attributes: ["first_name", "last_name"] }],
      },
    ],
  });
  return { is_taken: true, may_open: isJobStaff(job, viewer), job };
};
