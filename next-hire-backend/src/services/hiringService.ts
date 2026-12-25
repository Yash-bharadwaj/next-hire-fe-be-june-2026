import { Transaction } from "sequelize";
import { Interview, Placement, sequelize, Submission, User } from "../models";
import { runInBackground } from "../utils/background";
import { sendEmail } from "../utils/email";
import { logger } from "../utils/logger";

const FINAL_STATUSES = ["offered", "hired", "rejected"];

/** The vendor behind a submission, or undefined if someone else submitted it. */
export const findVendorId = async (submission: Submission): Promise<string | undefined> => {
  const submitter = await User.findByPk(submission.submitted_by, { attributes: ["id", "role"] });
  return submitter?.role === "vendor" ? submitter.id : undefined;
};

// Phone and in-person interviews need no meeting room.
const newMeetingLink = (submissionId: string, interviewType: string): string | undefined =>
  ["phone", "in_person"].includes(interviewType)
    ? undefined
    : `https://meet.jit.si/next-hire-${submissionId}-${Date.now()}`;

/** Tells the candidate when and where the interview is. Never delays the reply. */
export const emailInterviewToCandidate = (
  interview: Interview,
  { to, jobTitle, isNew }: { to?: string; jobTitle?: string; isNew: boolean },
) => {
  if (!to) return;
  const when = `${new Date(interview.scheduled_at).toUTCString()}`;
  const place = interview.meeting_link
    ? ` Meeting link: ${interview.meeting_link}`
    : interview.location
      ? ` Location: ${interview.location}`
      : "";
  runInBackground("interview email", () =>
    sendEmail({
      to,
      subject: isNew ? "Interview scheduled" : "Interview updated",
      text: `Your interview for ${jobTitle} is at ${when}.${place}`,
    }),
  );
};

/**
 * Schedules a submission's interview, or moves the one already scheduled, and
 * moves the submission along with it. Fields left undefined keep their value
 * when an interview is moved.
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
): Promise<{ interview: Interview; isNew: boolean }> => {
  const existing = await Interview.findOne({
    where: { submission_id: submission.id, status: "scheduled" },
  });
  const interviewType = values.interview_type || existing?.interview_type || "phone";
  const details = {
    interview_type: interviewType,
    scheduled_at: new Date(values.scheduled_at),
    duration_minutes: values.duration_minutes || existing?.duration_minutes || 60,
    location: values.location,
    meeting_link: values.meeting_link?.trim() || existing?.meeting_link || newMeetingLink(submission.id, interviewType),
    interviewer_id: values.interviewer_id || existing?.interviewer_id || userId,
    notes: values.notes,
  };

  const interview = await sequelize.transaction(async (transaction) => {
    const saved = existing
      ? await existing.update(details, { transaction })
      : await Interview.create(
          { ...details, submission_id: submission.id, status: "scheduled", created_by: userId },
          { transaction },
        );
    if (!FINAL_STATUSES.includes(submission.status)) {
      await submission.update({ status: "interview_scheduled" }, { transaction });
    }
    return saved;
  });
  return { interview, isNew: !existing };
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
) => {
  const existing = await Placement.findOne({ where: { submission_id: submission.id }, transaction });
  if (existing) {
    if (status === "hired") {
      await existing.update({ status: "active", start_date: new Date() }, { transaction });
    }
    return;
  }

  const job = submission.job!;
  const placement = await Placement.create(
    {
      job_id: job.id,
      candidate_id: submission.candidate_id,
      submission_id: submission.id,
      recruiter_id: job.assigned_to || job.created_by || userId,
      vendor_id: await findVendorId(submission),
      start_date: new Date(),
      placement_type: "permanent",
      salary: submission.expected_salary || job.salary_min || 0,
      salary_currency: job.salary_currency || "USD",
      status: status === "hired" ? "active" : "on_hold",
      location: job.location,
      work_arrangement: job.remote_work_allowed ? "remote" : "onsite",
      created_by: userId,
      onboarding_status: "pending",
    },
    { transaction },
  );
  logger.info(`Placement created ${placement.id} for submission ${submission.id}`);
};
