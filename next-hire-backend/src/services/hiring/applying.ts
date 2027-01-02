import { Op } from "sequelize";
import { type Candidate, Job, sequelize, Submission } from "../../models";
import type { Viewer } from "../../access/viewer";
import { createError } from "../../utils/appError";
import { isPastDeadline, knowsJob } from "../../utils/jobPermissions";

type Details = Partial<Pick<Submission, "cover_letter" | "expected_salary" | "availability_date" | "notes">>;

/** Applications that count towards the most that a job takes. One that was withdrawn makes room again. */
export const takesPlaceScope = () => ({ status: { [Op.ne]: "withdrawn" } });

/**
 * Puts a candidate forward for a job: the candidate, or the vendor who knows
 * them. Someone who is in already stays as they are, and `isNew` is false.
 */
export const applyFor = (
  jobId: string,
  candidate: Candidate,
  { cover_letter, expected_salary, availability_date, notes }: Details,
  viewer: Viewer,
): Promise<{ submission: Submission; isNew: boolean }> =>
  sequelize.transaction(async (transaction) => {
    // Held, so that two people at once can't both get the last place.
    const job = await Job.findByPk(jobId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!job || !knowsJob(job, viewer)) throw createError("Job not found", 404);
    if (job.status !== "active") throw createError("This job doesn't take applications now", 403);
    if (isPastDeadline(job.application_deadline)) throw createError("The application deadline has passed", 403);
    if (viewer.role === "vendor" && !job.vendor_eligible) {
      throw createError("This job isn't open to vendors", 403);
    }

    const there = { job_id: job.id, candidate_id: candidate.id };
    const existing = await Submission.findOne({ where: there, transaction });
    if (existing) return { submission: existing, isNew: false };

    const most = job.max_submissions_allowed;
    if (most && (await Submission.count({ where: { job_id: job.id, ...takesPlaceScope() }, transaction })) >= most) {
      throw createError("This job has all the applications it takes", 403);
    }
    const submission = await Submission.create(
      {
        ...there,
        submitted_by: viewer.userId,
        cover_letter,
        expected_salary,
        availability_date,
        notes,
        resume_url: candidate.resume_url || undefined,
      },
      { transaction },
    );
    return { submission, isNew: true };
  });
