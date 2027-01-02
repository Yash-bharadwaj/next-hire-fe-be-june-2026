import type { Transaction } from "sequelize";
import { Job, sequelize, type Submission } from "../../models";
import { CLOSED_SUBMISSION_STATUSES, ENDED_SUBMISSION_STATUSES } from "../../models/Submission";
import { createError } from "../../utils/appError";
import { withSubmissionStatus, withWithdrawal } from "../statusChanges";
import { cancelPlannedInterview } from "./interviews";
import { syncPlacement } from "./placements";
import { holdSubmission, type ChangedBy } from "./shared";

interface Move extends ChangedBy {
  notes?: string;
  /** False: refused with the time of the planned interview, until someone says that it can go. */
  mayCancelInterview?: boolean;
}

/**
 * Saves a change of status with everything that hangs on it: the interview that
 * nobody has to come to any more, and the placement that an offer or a hire brings.
 */
const change = (
  id: string,
  valuesOf: (submission: Submission) => Partial<Submission>,
  by: Move,
  within?: Transaction,
): Promise<Submission> => {
  const work = async (transaction: Transaction) => {
    const submission = await holdSubmission(id, transaction);
    const wasHired = !!submission.status_history?.some(({ to }) => to === "hired");
    await submission.update(valuesOf(submission), { transaction });
    if (ENDED_SUBMISSION_STATUSES.includes(submission.status)) {
      await cancelPlannedInterview(submission, by, transaction);
    }
    const job = await Job.findByPk(submission.job_id, { transaction });
    await syncPlacement({ submission, job: job!, wasHired }, by, transaction);
    return submission;
  };
  return within ? work(within) : sequelize.transaction(work);
};

/** Moves an application to another status. Every way of doing that comes here. */
export const moveSubmission = (id: string, status: Submission["status"], by: Move, within?: Transaction) =>
  change(id, (submission) => withSubmissionStatus(submission, status, by.userId, by.notes), by, within);

/** The candidate takes the application back, or the vendor who sent them. The team uses `moveSubmission`. */
export const withdrawSubmission = (id: string, who: "candidate" | "vendor", by: ChangedBy) =>
  change(
    id,
    (submission) => {
      if (CLOSED_SUBMISSION_STATUSES.includes(submission.status)) {
        throw createError("This application is closed already, so it can't be withdrawn", 400);
      }
      return withWithdrawal(submission, by.userId, who);
    },
    by,
  );
