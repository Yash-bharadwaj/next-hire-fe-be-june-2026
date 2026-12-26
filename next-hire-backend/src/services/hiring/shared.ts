import type { Transaction } from "sequelize";
import { Submission } from "../../models";
import { createError } from "../../utils/appError";

/** Who made a change, and in which time zone they read a time. */
export interface ChangedBy {
  userId: string;
  timeZone?: string;
}

/** Holds an application until the transaction ends, so that two people at once come one after the other. */
export const holdSubmission = async (id: string, transaction: Transaction): Promise<Submission> => {
  const submission = await Submission.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!submission) throw createError("Submission not found", 404);
  return submission;
};
