import { layOutEmail } from "../automations/documents/email";
import { toPlainText } from "../automations/documents/text";
import { findTeamMember } from "../automations/people";
import type { FilledBlock } from "../automations/types";
import { Submission, type Interview } from "../models";
import { runInBackground } from "../utils/background";
import { writeInvitation } from "../utils/calendarInvitation";
import { deliverEmail } from "../utils/email";
import { createFieldError } from "../utils/appError";
import { readEmailAddress } from "../utils/emailAddress";
import { appointmentOf, describeInterview, SUBMISSION_FACTS } from "./calendar/appointment";
import { isStillPlanned, occasionOf, TYPES, whenOf } from "./interviewEmails";

/** An interviewer without an account, such as a manager at the client. They only get emails with an invitation. */

type Guest = Pick<Interview, "interviewer_email" | "interviewer_name">;

const LONGEST_NAME = 120;

/** What was entered about them. Undefined leaves it as it is, and no address means that a team member holds it. */
export const readGuest = (body: Record<string, unknown>): Guest => {
  const { interviewer_email: given, interviewer_name: name } = body;
  if (given === undefined) return {};
  if (given === null || given === "") return { interviewer_email: null, interviewer_name: null };
  const email = readEmailAddress(given);
  if (!email) throw createFieldError("interviewer_email", "Enter a valid email address for the interviewer");
  const written = typeof name === "string" ? name.trim().slice(0, LONGEST_NAME) : "";
  return { interviewer_email: email, interviewer_name: written || null };
};

type News = "scheduled" | "moved" | "cancelled";

const TEXTS: Record<News, { subject: string; opening: string }> = {
  scheduled: { subject: "Invitation", opening: "You are invited to hold this interview. Here are the details." },
  moved: { subject: "Updated", opening: "This interview has been updated. Here are the current details." },
  cancelled: { subject: "Cancelled", opening: "You don't have to hold this interview any more." },
};

const tell = async (interview: Interview, news: News, timeZone?: string, senderId?: string) => {
  const email = interview.interviewer_email!;
  const [submission, sender] = await Promise.all([
    Submission.findByPk(interview.submission_id, SUBMISSION_FACTS),
    findTeamMember(senderId ?? interview.created_by),
  ]);
  const isOff = news === "cancelled";
  const { title, place } = describeInterview(interview, submission);
  const { subject, opening } = TEXTS[news];
  const rows = [
    { label: "When", text: whenOf(interview, timeZone) },
    { label: "Length", text: `${interview.duration_minutes} minutes` },
    { label: "Type", text: TYPES[interview.interview_type] },
    ...(place && !interview.meeting_link ? [{ label: "Where", text: place }] : []),
  ];
  const blocks: FilledBlock[] = [
    { type: "text", text: `Hi ${interview.interviewer_name?.split(" ")[0] || "there"},` },
    { type: "text", text: opening },
    { type: "details", rows: isOff ? rows.slice(0, 1) : rows },
    ...(interview.meeting_link && !isOff
      ? [{ type: "button" as const, label: "Join Interview", url: interview.meeting_link }]
      : []),
    ...(sender ? [{ type: "text" as const, text: `Questions? Reply to this email to reach ${sender.name}.` }] : []),
  ];
  const page = { title: `${subject}: ${title}`, blocks };
  await deliverEmail({
    to: email,
    subject: page.title.replace(/\s+/g, " "),
    text: toPlainText(blocks),
    html: (await layOutEmail(page)).html,
    replyTo: sender?.email,
    invitation: writeInvitation({
      ...appointmentOf(interview, submission, new Date()),
      // Their own entry, and without the link to a page that they can't open.
      id: `${interview.id}-guest`,
      notes: interview.meeting_link ? `Join here: ${interview.meeting_link}` : undefined,
      timeZone,
      isCancelled: isOff,
      guest: { email, name: interview.interviewer_name || email },
    }),
  });
};

/** Tells the guest who holds or held an interview what a change means for them, without keeping the person waiting. */
export const inviteGuestLater = (
  { before, after }: { before?: Interview; after?: Interview },
  timeZone?: string,
  userId?: string,
) =>
  runInBackground("guest interviewer email", async () => {
    const held = before?.interviewer_email && isStillPlanned(before) ? before : undefined;
    const holds = after?.interviewer_email && isStillPlanned(after) ? after : undefined;
    const isSame = held?.interviewer_email === holds?.interviewer_email;
    // One that is over, or was missed, is no news. One that somebody else holds now is.
    const isTakenAway = !holds && (!after || after.status === "cancelled" || isStillPlanned(after));
    if (held && (isTakenAway || (holds && !isSame))) await tell(held, "cancelled", timeZone, userId);
    if (!holds) return;
    if (!held || !isSame) await tell(holds, "scheduled", timeZone, userId);
    else if (occasionOf(held, holds)) await tell(holds, "moved", timeZone, userId);
  });
