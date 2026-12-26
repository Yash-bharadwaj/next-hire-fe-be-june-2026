import { randomUUID } from "node:crypto";
import { Transaction } from "sequelize";
import { Candidate, Interview, Job, Placement, sequelize, Submission, User } from "../models";
import { logger } from "../utils/logger";
import { todayIn } from "../utils/timeZone";
import { createError } from "../middleware/errorHandler";
import { bookMeeting } from "./calendar/interviews";
import { whenOf } from "./interviewEmails";
import { withSubmissionStatus } from "./statusChanges";

/** Where an application stays when an interview is planned: decided already, or in a named round. */
const KEEPS_ITS_STATUS = ["first_round", "technical_round", "final_round", "offered", "hired", "rejected"];

const PLACEMENT_TYPES: Partial<Record<Job["job_type"], Placement["placement_type"]>> = {
  contract: "contract",
  temporary: "temporary",
};

/** The vendor behind a submission, or undefined if someone else submitted it. */
export const findVendorId = async (submission: Submission): Promise<string | undefined> => {
  const submitter = await User.findByPk(submission.submitted_by, { attributes: ["id", "role"] });
  return submitter?.role === "vendor" ? submitter.id : undefined;
};

// Phone and in-person interviews need no meeting room.
const isOnline = (interviewType: string) => !["phone", "in_person"].includes(interviewType);

/** For everyone without a calendar of their own that makes one. */
const newMeetingLink = (submissionId: string) => `https://meet.jit.si/next-hire-${submissionId}-${Date.now()}`;

/**
 * Schedules a submission's interview, or moves the one already scheduled, and
 * moves the submission along with it. Fields left undefined keep their value
 * when an interview is moved, and `before` is how it was then. Moving one also
 * writes to the candidate, so it is refused until someone says that they mean it.
 */
export const saveScheduledInterview = async (
  submission: Submission,
  values: {
    interview_type?: Interview["interview_type"];
    scheduled_at: string | Date;
    duration_minutes?: number;
    location?: string;
    /** Left empty, an online interview keeps its link or gets a new one. */
    meeting_link?: string;
    interviewer_id?: string;
    notes?: string;
  },
  userId: string,
  { replace, timeZone }: { replace: boolean; timeZone?: string },
): Promise<{ interview: Interview; before?: Interview }> => {
  const existing = await Interview.findOne({
    where: { submission_id: submission.id, status: "scheduled" },
  });
  if (existing && !replace) {
    const when = whenOf(existing, timeZone);
    throw createError(`This submission already has an interview on ${when}.`, 409);
  }
  const before = existing?.get({ plain: true }) as Interview | undefined;
  const interviewType = values.interview_type || existing?.interview_type || "phone";
  const id = existing?.id ?? randomUUID();
  const details = {
    interview_type: interviewType,
    scheduled_at: new Date(values.scheduled_at),
    duration_minutes: values.duration_minutes || existing?.duration_minutes || 60,
    location: values.location,
    meeting_link: values.meeting_link?.trim() || existing?.meeting_link,
    interviewer_id: values.interviewer_id || existing?.interviewer_id || userId,
    notes: values.notes,
  };
  if (!details.meeting_link && isOnline(interviewType)) {
    const planned = { ...details, id, submission_id: submission.id, created_by: userId };
    details.meeting_link = (!existing && (await bookMeeting(planned))) || newMeetingLink(submission.id);
  }

  const interview = await sequelize.transaction(async (transaction) => {
    const saved = existing
      ? await existing.update(details, { transaction })
      : await Interview.create(
          { ...details, id, submission_id: submission.id, status: "scheduled", created_by: userId },
          { transaction },
        );
    if (!KEEPS_ITS_STATUS.includes(submission.status)) {
      await submission.update(withSubmissionStatus(submission, "interview_scheduled", userId), { transaction });
    }
    return saved;
  });
  return { interview, before };
};

/** Whether a candidate can start somewhere follows from whether they work in a placement of ours. */
export const syncAvailability = async (candidateId: string, transaction?: Transaction) => {
  const [candidate, active] = await Promise.all([
    Candidate.findByPk(candidateId, { transaction }),
    Placement.count({ where: { candidate_id: candidateId, status: "active" }, transaction }),
  ]);
  await candidate?.update({ availability_status: active ? "not_available" : "available" }, { transaction });
};

/** The planned start of the job, or today when that has passed or nobody said. */
const firstDay = (job: Job, timeZone?: string) => {
  const today = todayIn(timeZone);
  const planned = job.start_date && new Date(job.start_date).toISOString().slice(0, 10);
  return new Date(planned && planned > today ? planned : today);
};

const arrangementOf = ({ location, remote_work_allowed }: Job): Placement["work_arrangement"] => {
  if (/\bhybrid\b/i.test(location)) return "hybrid";
  return remote_work_allowed ? "remote" : "onsite";
};

/**
 * Keeps the placement in step with an offer or hire: an offer creates one on
 * hold, a hire starts it. Expects `submission.job` to be loaded.
 */
export const syncPlacement = async (
  submission: Submission,
  status: "offered" | "hired",
  userId: string,
  transaction: Transaction,
  timeZone?: string,
) => {
  const job = submission.job!;
  const start_date = firstDay(job, timeZone);
  const existing = await Placement.findOne({ where: { submission_id: submission.id }, transaction });
  if (existing) {
    if (status === "hired") {
      await existing.update({ status: "active", start_date }, { transaction });
      await syncAvailability(submission.candidate_id, transaction);
    }
    return;
  }

  const placement = await Placement.create(
    {
      job_id: job.id,
      candidate_id: submission.candidate_id,
      submission_id: submission.id,
      recruiter_id: job.assigned_to || job.created_by || userId,
      vendor_id: await findVendorId(submission),
      start_date,
      placement_type: PLACEMENT_TYPES[job.job_type] ?? "permanent",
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
