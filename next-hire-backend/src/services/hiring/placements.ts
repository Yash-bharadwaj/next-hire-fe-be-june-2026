import type { CreationAttributes, Transaction } from "sequelize";
import { acrossCompanies } from "../../config/company";
import { Candidate, Job, Placement, sequelize, type Submission, User } from "../../models";
import { CLOSED_SUBMISSION_STATUSES, ENDED_SUBMISSION_STATUSES } from "../../models/Submission";
import { createError } from "../../utils/appError";
import { logger } from "../../utils/logger";
import { todayIn } from "../../utils/timeZone";
import { startWithType } from "../placementTypes";
import { withPlacementStatus, withSubmissionStatus } from "../statusChanges";
import { holdSubmission, type ChangedBy } from "./shared";

const PLACEMENT_TYPES: Partial<Record<Job["job_type"], Placement["placement_type"]>> = {
  contract: "contract",
  temporary: "temporary",
};

/** The vendor behind a submission, or undefined if someone else submitted it. */
const findVendorId = async (submission: Submission): Promise<string | undefined> => {
  const submitter = await User.findByPk(submission.submitted_by, { attributes: ["id", "role"] });
  return submitter?.role === "vendor" ? submitter.id : undefined;
};

/** Whether a candidate can start somewhere follows from whether they work in a placement, of whichever company. */
const syncAvailability = (candidateId: string, transaction: Transaction) =>
  acrossCompanies(async () => {
    const [candidate, active] = await Promise.all([
      Candidate.findByPk(candidateId, { transaction }),
      Placement.count({ where: { candidate_id: candidateId, status: "active" }, transaction }),
    ]);
    await candidate?.update({ availability_status: active ? "not_available" : "available" }, { transaction });
  });

/** The planned start of the job, or today when that has passed or nobody said. */
const firstDay = (job: Job, today: string) => {
  const planned = job.start_date && new Date(job.start_date).toISOString().slice(0, 10);
  return new Date(planned && planned > today ? planned : today);
};

const arrangementOf = ({ location, remote_work_allowed }: Job): Placement["work_arrangement"] => {
  if (/\bhybrid\b/i.test(location)) return "hybrid";
  return remote_work_allowed ? "remote" : "onsite";
};

/** The latest one of an application, which can have an older one that is over. */
const findLatest = (submissionId: string, transaction: Transaction) =>
  Placement.findOne({ where: { submission_id: submissionId }, order: [["created_at", "DESC"]], transaction });

/** Changes a placement, and with its status whether the candidate is free. */
export const changePlacement = async (placement: Placement, values: Partial<Placement>, within?: Transaction) => {
  const before = placement.status;
  const isMoved = !!values.status && values.status !== before;
  const work = async (transaction: Transaction) => {
    await placement.update({ ...(isMoved && withPlacementStatus(values.status!)), ...values }, { transaction });
    if (isMoved) await syncAvailability(placement.candidate_id, transaction);
  };
  await (within ? work(within) : sequelize.transaction(work));
};

export const removePlacement = (placement: Placement) =>
  sequelize.transaction(async (transaction) => {
    await placement.destroy({ transaction });
    if (placement.status === "active") await syncAvailability(placement.candidate_id, transaction);
  });

interface Moved {
  submission: Submission;
  job: Job;
  /** Whether it was at "hired" before, so that a wrong click doesn't cost the first day of work. */
  wasHired: boolean;
}

/**
 * Keeps the placement in step with its application: an offer puts one on hold, a
 * hire starts it, a rejection or withdrawal ends it, and a hire that is taken back
 * puts it on hold.
 */
export const syncPlacement = async (
  { submission, job, wasHired }: Moved,
  { userId, timeZone }: ChangedBy,
  transaction: Transaction,
) => {
  const { status } = submission;
  const existing = await findLatest(submission.id, transaction);
  const today = todayIn(timeZone);

  if (existing) {
    const isRunning = existing.status === "active";
    const isOpen = isRunning || existing.status === "on_hold";
    if (status === "hired" && !isRunning) {
      const isAgreed = wasHired || new Date(existing.start_date).toISOString().slice(0, 10) >= today;
      const start_date = isAgreed ? existing.start_date : firstDay(job, today);
      await changePlacement(existing, { status: "active", start_date }, transaction);
    } else if (ENDED_SUBMISSION_STATUSES.includes(status) && isOpen) {
      const decided = isRunning ? "The hire was taken back" : "The offer didn't lead to a hire";
      const reason = status === "withdrawn" ? "The candidate withdrew" : decided;
      await changePlacement(existing, withPlacementStatus("terminated", reason), transaction);
    } else if (!CLOSED_SUBMISSION_STATUSES.includes(status) && isRunning) {
      await changePlacement(existing, { status: "on_hold" }, transaction);
    } else if (status === "offered" && existing.status === "terminated") {
      await changePlacement(existing, { status: "on_hold" }, transaction);
    }
    return;
  }

  if (status !== "offered" && status !== "hired") return;
  const placement_type = PLACEMENT_TYPES[job.job_type] ?? "permanent";
  const placement = await Placement.create(
    {
      ...(await startWithType(job, placement_type, transaction)),
      job_id: job.id,
      candidate_id: submission.candidate_id,
      submission_id: submission.id,
      recruiter_id: job.assigned_to || job.created_by || userId,
      vendor_id: await findVendorId(submission),
      start_date: firstDay(job, today),
      placement_type,
      salary: submission.expected_salary || job.salary_min || 0,
      salary_currency: job.salary_currency || "USD",
      status: status === "hired" ? "active" : "on_hold",
      location: job.location,
      work_arrangement: arrangementOf(job),
      created_by: userId,
      onboarding_status: "pending",
    },
    { transaction },
  );
  if (status === "hired") await syncAvailability(submission.candidate_id, transaction);
  logger.info(`Placement created ${placement.id} for submission ${submission.id}`);
};

type PlacementDetails = Omit<
  CreationAttributes<Placement>,
  "job_id" | "candidate_id" | "submission_id" | "recruiter_id" | "vendor_id" | "status" | "created_by"
>;

/** A placement that someone fills in by hand. It hires the candidate, and takes over what an offer began. */
export const recordPlacement = (submissionId: string, details: PlacementDetails, userId: string) =>
  sequelize.transaction(async (transaction) => {
    const submission = await holdSubmission(submissionId, transaction);
    const existing = await findLatest(submission.id, transaction);
    if (existing?.status === "active") throw createError("This candidate already has a placement for this job", 409);

    const job = await Job.findByPk(submission.job_id, { attributes: ["id", "country", "tax_terms"], transaction });
    const start =
      job && !existing
        ? await startWithType(job, details.placement_type ?? "permanent", transaction, details.employment_type)
        : {};

    const waiting = existing?.status === "on_hold" ? existing : undefined;
    if (waiting) await changePlacement(waiting, { ...details, status: "active" }, transaction);
    const placement =
      waiting ??
      (await Placement.create(
        {
          ...start,
          ...details,
          job_id: submission.job_id,
          candidate_id: submission.candidate_id,
          submission_id: submission.id,
          recruiter_id: userId,
          vendor_id: await findVendorId(submission),
          status: "active",
          created_by: userId,
        },
        { transaction },
      ));
    await submission.update(withSubmissionStatus(submission, "hired", userId), { transaction });
    await syncAvailability(submission.candidate_id, transaction);
    return placement;
  });
