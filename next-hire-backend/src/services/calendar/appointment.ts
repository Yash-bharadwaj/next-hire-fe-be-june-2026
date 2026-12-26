import { Candidate, Job, Submission, type Interview } from "../../models";
import { appUrl } from "../../utils/appUrl";
import type { Appointment } from "../../utils/calendarInvitation";
import { senderOf } from "../../utils/email";

/** An interview as the calendar of the interviewer shows it. A candidate gets another text. */

/** What has to be known about the submission of an interview. */
export const SUBMISSION_FACTS = {
  attributes: ["id"],
  include: [
    { model: Job, as: "job", attributes: ["title", "company_name"] },
    { model: Candidate, as: "candidate", attributes: ["first_name", "last_name"] },
  ],
};

export type Planned = Pick<
  Interview,
  | "id"
  | "submission_id"
  | "interviewer_id"
  | "created_by"
  | "scheduled_at"
  | "duration_minutes"
  | "location"
  | "meeting_link"
>;

export const describeInterview = (
  { id, location, meeting_link }: Pick<Planned, "id" | "location" | "meeting_link">,
  submission?: Submission | null,
) => {
  const { job, candidate } = submission ?? {};
  const name = [candidate?.first_name, candidate?.last_name].filter(Boolean).join(" ") || "Candidate";
  const url = `${appUrl()}/dashboard/interviews/${id}`;
  return {
    title: `Interview: ${name} for ${job?.title ?? "a job"}`,
    client: job?.company_name,
    place: meeting_link || location || undefined,
    url,
    notes: [job?.company_name, meeting_link && `Join here: ${meeting_link}`, `Details: ${url}`]
      .filter(Boolean)
      .join("\n"),
  };
};

/** `changedAt`: the newest version counts for a calendar, so each has to be later than those before. */
export const appointmentOf = (
  interview: Planned & Pick<Interview, "created_at">,
  submission: Submission | null | undefined,
  changedAt: Date,
): Omit<Appointment, "timeZone" | "guest"> => {
  const { title, place, notes } = describeInterview(interview, submission);
  return {
    // Whoever holds it has an entry of their own, apart from the candidate's and from that of someone before.
    id: `${interview.id}-${interview.interviewer_id}`,
    version: Math.max(0, Math.floor((changedAt.getTime() - new Date(interview.created_at).getTime()) / 1000)),
    title,
    start: new Date(interview.scheduled_at),
    minutes: interview.duration_minutes,
    place,
    link: interview.meeting_link,
    notes,
    organizer: senderOf(),
  };
};
