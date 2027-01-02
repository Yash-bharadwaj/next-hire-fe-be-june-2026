import { randomUUID } from "node:crypto";
import type { Transaction } from "sequelize";
import { Interview, sequelize, type Submission } from "../../models";
import { CLOSED_SUBMISSION_STATUSES, ENDED_SUBMISSION_STATUSES } from "../../models/Submission";
import { createError } from "../../utils/appError";
import { bookMeeting } from "../calendar/interviews";
import { emailInterviewLater, isStillPlanned, occasionOf, whenOf } from "../interviewEmails";
import { withSubmissionStatus } from "../statusChanges";
import { inviteGuestLater } from "../guestInterviewer";
import { inviteTeamLater } from "../teamInvitations";
import { followWithTask } from "./interviewTask";
import { holdSubmission, type ChangedBy } from "./shared";

/** Where an application stays, whatever happens to an interview: decided already, or in a named round. */
const KEEPS_ITS_STATUS = ["first_round", "technical_round", "final_round", "offered", ...CLOSED_SUBMISSION_STATUSES];

export interface InterviewDetails {
  interview_type?: Interview["interview_type"];
  scheduled_at: string | Date;
  duration_minutes?: number;
  location?: string;
  /** Left empty, an online interview keeps its link or gets a new one. */
  meeting_link?: string;
  interviewer_id?: string;
  /** Someone outside the team. Null gives it back to the team. */
  interviewer_email?: string | null;
  interviewer_name?: string | null;
  notes?: string;
}

// Phone and in-person interviews need no meeting room.
const isOnline = (interviewType: string) => !["phone", "in_person"].includes(interviewType);

/** For everyone without a calendar of their own that makes one. */
const newMeetingLink = (submissionId: string) => `https://meet.jit.si/next-hire-${submissionId}-${Date.now()}`;

/** Tells the candidate and whoever holds or held the interview, by email and in their calendars. */
const tellEveryone = (before: Interview | undefined, after: Interview, { userId, timeZone }: ChangedBy) => {
  const occasion = before ? occasionOf(before, after) : "scheduled";
  if (occasion) emailInterviewLater(after.id, occasion, timeZone, userId);
  inviteTeamLater({ before, after }, timeZone, userId);
  inviteGuestLater({ before, after }, timeZone, userId);
};

const asItIs = (interview: Interview) => interview.get({ plain: true }) as Interview;

/** The one that is still to come. One that is over, and that nobody marked as done, is in nobody's way. */
const findPlanned = async (submissionId: string, transaction?: Transaction): Promise<Interview | undefined> =>
  (await Interview.findAll({ where: { submission_id: submissionId, status: "scheduled" }, transaction })).find(
    isStillPlanned,
  );

const moveAlong = async (
  submission: Submission,
  status: "interview_scheduled" | "interviewed",
  userId: string,
  transaction: Transaction,
) => {
  if (KEEPS_ITS_STATUS.includes(submission.status)) return;
  await submission.update(withSubmissionStatus(submission, status, userId), { transaction });
};

/**
 * Schedules the interview of an application, or moves the one already planned, and
 * moves the application along with it. Fields left undefined keep their value when
 * an interview is moved. Moving one also writes to the candidate, so it is refused
 * until someone says that they mean it.
 */
export const saveScheduledInterview = async (
  submission: Submission,
  values: InterviewDetails,
  by: ChangedBy,
  { replace }: { replace: boolean },
): Promise<{ interview: Interview; isNew: boolean }> => {
  if (ENDED_SUBMISSION_STATUSES.includes(submission.status)) {
    throw createError(`This application was ${submission.status}. Move it to another stage first.`, 400);
  }
  const { userId, timeZone } = by;
  const refuseSecond = (planned: Interview) => {
    throw createError(`This submission already has an interview on ${whenOf(planned, timeZone)}.`, 409);
  };
  const existing = await findPlanned(submission.id);
  if (existing && !replace) refuseSecond(existing);
  const before = existing && asItIs(existing);
  const interviewType = values.interview_type || existing?.interview_type || "phone";
  const id = existing?.id ?? randomUUID();
  const details = {
    interview_type: interviewType,
    scheduled_at: new Date(values.scheduled_at),
    duration_minutes: values.duration_minutes || existing?.duration_minutes || 60,
    location: values.location,
    meeting_link: values.meeting_link?.trim() || existing?.meeting_link,
    interviewer_id: values.interviewer_id || existing?.interviewer_id || userId,
    interviewer_email: values.interviewer_email,
    interviewer_name: values.interviewer_name,
    notes: values.notes,
  };
  if (!details.meeting_link && isOnline(interviewType)) {
    const planned = { ...details, id, submission_id: submission.id, created_by: userId };
    details.meeting_link = (!existing && (await bookMeeting(planned))) || newMeetingLink(submission.id);
  }

  const interview = await sequelize.transaction(async (transaction) => {
    const held = await holdSubmission(submission.id, transaction);
    // Someone else, or a second click, was faster.
    const other = await findPlanned(submission.id, transaction);
    if (other && other.id !== id) refuseSecond(other);
    const saved = existing
      ? await existing.update(details, { transaction })
      : await Interview.create(
          { ...details, id, submission_id: submission.id, status: "scheduled", created_by: userId },
          { transaction },
        );
    await followWithTask(saved, userId, transaction);
    await moveAlong(held, "interview_scheduled", userId, transaction);
    return saved;
  });
  tellEveryone(before, interview, by);
  return { interview, isNew: !before };
};

/** Changes an interview, and moves the application along when it took place. */
export const changeInterview = async (interview: Interview, values: Partial<Interview>, by: ChangedBy) => {
  const before = asItIs(interview);
  await sequelize.transaction(async (transaction) => {
    const submission = await holdSubmission(interview.submission_id, transaction);
    await interview.update(values, { transaction });
    await followWithTask(interview, interview.created_by, transaction);
    const tookPlace = interview.status === "completed" && before.status !== "completed";
    if (tookPlace) await moveAlong(submission, "interviewed", by.userId, transaction);
  });
  tellEveryone(before, interview, by);
};

/** Nobody has to come to the interview of an application that is over. */
export const cancelPlannedInterview = async (
  submission: Submission,
  { mayCancelInterview = true, ...by }: ChangedBy & { mayCancelInterview?: boolean },
  transaction: Transaction,
) => {
  const interview = await findPlanned(submission.id, transaction);
  if (!interview) return;
  if (!mayCancelInterview) {
    throw createError(`There is an interview on ${whenOf(interview, by.timeZone)}.`, 409);
  }
  const before = asItIs(interview);
  await interview.update({ status: "cancelled" }, { transaction });
  await followWithTask(interview, interview.created_by, transaction);
  transaction.afterCommit(() => tellEveryone(before, interview, by));
};
