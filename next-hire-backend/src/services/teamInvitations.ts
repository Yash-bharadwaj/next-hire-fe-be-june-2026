import { layOutEmail } from "../automations/documents/email";
import { toPlainText } from "../automations/documents/text";
import { findTeamMember } from "../automations/people";
import type { FilledBlock } from "../automations/types";
import { Submission, type Interview } from "../models";
import { runInBackground } from "../utils/background";
import { writeInvitation } from "../utils/calendarInvitation";
import { deliverEmail } from "../utils/email";
import { findAccount, isSignedIn } from "./calendar/accounts";
import { appointmentOf, describeInterview, SUBMISSION_FACTS } from "./calendar/appointment";
import { findLink, isRead } from "./calendar/link";
import { isStillPlanned, occasionOf, TYPES, whenOf } from "./interviewEmails";

/** Tells the interviewer, by email and in whichever calendar they use. */

type News = "scheduled" | "moved" | "cancelled" | "passed_on";

const TEXTS: Record<News, { subject: string; opening: string }> = {
  scheduled: { subject: "New", opening: "You have a new interview. Here are the details." },
  moved: { subject: "Updated", opening: "This interview has been updated. Here are the current details." },
  cancelled: { subject: "Cancelled", opening: "This interview has been cancelled." },
  passed_on: { subject: "Reassigned", opening: "Someone else holds this interview now." },
};

/** Since when their calendar follows the interviews by itself, if it does. */
const followsSince = async (userId: string): Promise<Date | undefined> => {
  const [account, link] = await Promise.all([findAccount(userId), findLink(userId)]);
  const since = [isSignedIn(account) && account.created_at, isRead(link) && link.read_since];
  return since.flatMap((date) => (date ? [new Date(date)] : [])).sort((a, b) => a.getTime() - b.getTime())[0];
};

const tell = async (interview: Interview, news: News, timeZone?: string, senderId?: string) => {
  const holder = await findTeamMember(interview.interviewer_id);
  if (!holder) return;
  // One that the calendar has by itself would be there twice. An invitation from before still has to follow.
  const since = await followsSince(holder.id);
  const isInCalendar = !!since && since <= new Date(interview.created_at);
  if (isInCalendar && holder.id === senderId) return;

  const [submission, sender] = await Promise.all([
    Submission.findByPk(interview.submission_id, SUBMISSION_FACTS),
    senderId && senderId !== holder.id ? findTeamMember(senderId) : undefined,
  ]);
  const isOff = news === "cancelled" || news === "passed_on";
  const { title, client, place, url } = describeInterview(interview, submission);
  const { subject, opening } = TEXTS[news];
  const rows = [
    { label: "When", text: whenOf(interview, timeZone) },
    { label: "Length", text: `${interview.duration_minutes} minutes` },
    { label: "Type", text: TYPES[interview.interview_type] },
    ...(client ? [{ label: "Client", text: client }] : []),
    ...(place ? [{ label: interview.meeting_link ? "Join here" : "Where", text: place }] : []),
  ];
  const blocks: FilledBlock[] = [
    { type: "text", text: `Hi ${holder.name.split(" ")[0]},` },
    { type: "text", text: opening },
    { type: "details", rows: isOff ? rows.slice(0, 1) : rows },
    ...(isOff ? [] : [{ type: "button" as const, label: "Open Interview", url }]),
  ];
  const page = { title: `${subject} ${title.replace("Interview", "interview")}`, blocks };
  await deliverEmail({
    to: holder.email,
    subject: page.title.replace(/\s+/g, " "),
    text: toPlainText(blocks),
    html: (await layOutEmail(page)).html,
    replyTo: sender?.email,
    ...(!isInCalendar && {
      invitation: writeInvitation({
        ...appointmentOf(interview, submission, new Date()),
        timeZone,
        isCancelled: isOff,
        guest: holder,
      }),
    }),
  });
};

/**
 * Tells everyone who holds or held an interview what a change means for them,
 * without keeping the person waiting. Left out: `before` for a new one, `after`
 * for one that was deleted.
 */
export const inviteTeamLater = (
  { before, after }: { before?: Interview; after?: Interview },
  timeZone?: string,
  userId?: string,
) =>
  runInBackground("interviewer email", async () => {
    const held = before && isStillPlanned(before) ? before : undefined;
    const holds = after && isStillPlanned(after) ? after : undefined;
    const isSame = held?.interviewer_id === holds?.interviewer_id;
    if (held && holds && !isSame) await tell(held, "passed_on", timeZone, userId);
    // One that is over or was missed stays in the calendar.
    if (held && (!after || after.status === "cancelled")) await tell(held, "cancelled", timeZone, userId);
    if (!holds) return;
    if (!held || !isSame) await tell(holds, "scheduled", timeZone, userId);
    else if (occasionOf(held, holds)) await tell(holds, "moved", timeZone, userId);
  });
