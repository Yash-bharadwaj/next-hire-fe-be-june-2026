import { layOutEmail } from "../automations/documents/email";
import { toPlainText } from "../automations/documents/text";
import type { FilledBlock } from "../automations/types";
import { Candidate, Interview, Job, Submission, User } from "../models";
import { runInBackground } from "../utils/background";
import { writeInvitation, type Invitation } from "../utils/calendarInvitation";
import { senderOf } from "../utils/email";
import { emailCandidate } from "./candidateEmails";

/** Everything that is said to a candidate about an interview: by email, and in the calendar. */

export type Occasion = "scheduled" | "moved" | "cancelled" | "reminder";

export const TYPES: Record<Interview["interview_type"], string> = {
  phone: "Phone",
  video: "Video",
  in_person: "In person",
  technical: "Technical",
  behavioral: "Behavioral",
};

const TEXTS: Record<Occasion, { subject: string; opening: string }> = {
  scheduled: { subject: "Your interview for", opening: "Your interview is scheduled. Here are the details." },
  moved: {
    subject: "Updated: your interview for",
    opening: "Your interview has been updated. Here are the current details.",
  },
  cancelled: { subject: "Cancelled: your interview for", opening: "This interview has been cancelled." },
  reminder: { subject: "Reminder: your interview for", opening: "This is a reminder of your upcoming interview." },
};

/** An interview with its job and candidate, which every email and invitation needs. */
export const findInterview = (id: string) =>
  Interview.findByPk(id, {
    include: [
      {
        model: Submission,
        as: "submission",
        include: [
          { model: Job, as: "job", attributes: ["id", "title"] },
          {
            model: Candidate,
            as: "candidate",
            attributes: ["id", "first_name", "last_name"],
            include: [{ model: User, as: "user", attributes: ["id", "email"] }],
          },
        ],
      },
    ],
  });

const factsOf = (interview: Interview) => {
  const { job, candidate } = interview.submission ?? {};
  return {
    title: job?.title ?? "your application",
    firstName: candidate?.first_name ?? "",
    guest: candidate?.user?.email && {
      email: candidate.user.email,
      name: [candidate.first_name, candidate.last_name].filter(Boolean).join(" "),
    },
    place: interview.meeting_link || interview.location || undefined,
  };
};

const isAhead = ({ scheduled_at, duration_minutes }: Interview) =>
  new Date(scheduled_at).getTime() + duration_minutes * 60_000 > Date.now();

/** Whether a candidate has to know that it is cancelled: it was planned, and is still to come. */
export const isStillPlanned = (interview: Interview) => interview.status === "scheduled" && isAhead(interview);

/**
 * The invitation as the interview is now, or nothing when it is over. For a
 * calendar the newest version counts, so each one is later than those before.
 */
export const invitationOf = (
  interview: Interview,
  {
    isCancelled = interview.status === "cancelled",
    isForGuest = true,
    timeZone,
  }: { isCancelled?: boolean; isForGuest?: boolean; timeZone?: string } = {},
): Invitation | undefined => {
  const { title, guest, place } = factsOf(interview);
  if (!isAhead(interview) || !(isCancelled || interview.status === "scheduled")) return undefined;
  return writeInvitation({
    id: interview.id,
    version: Math.max(0, Math.floor((Date.now() - new Date(interview.created_at).getTime()) / 1000)),
    title: `Interview for ${title}`,
    start: new Date(interview.scheduled_at),
    minutes: interview.duration_minutes,
    timeZone,
    place,
    link: interview.meeting_link,
    notes: interview.meeting_link ? `Join here: ${interview.meeting_link}` : undefined,
    isCancelled,
    organizer: senderOf(),
    guest: isForGuest && guest ? guest : undefined,
  });
};

/** With the time zone, because the candidate can be somewhere else. */
export const whenOf = ({ scheduled_at }: Interview, timeZone = "UTC") =>
  new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(scheduled_at));

/** Tells the candidate. False when there is no address, or when it didn't go out. */
export const emailInterview = async (
  interview: Interview,
  occasion: Occasion,
  timeZone?: string,
  sender?: Pick<User, "id" | "email"> | null,
): Promise<boolean> => {
  const { title, firstName, guest, place } = factsOf(interview);
  if (!guest) return false;
  const { subject, opening } = TEXTS[occasion];
  const isCancelled = occasion === "cancelled";
  const rows = [
    { label: "When", text: whenOf(interview, timeZone) },
    { label: "Length", text: `${interview.duration_minutes} minutes` },
    { label: "Type", text: TYPES[interview.interview_type] },
    // A link has a button of its own.
    ...(place && !interview.meeting_link ? [{ label: "Where", text: place }] : []),
  ];
  const invitation = invitationOf(interview, { isCancelled, timeZone });
  const blocks: FilledBlock[] = [
    { type: "text", text: `Hi ${firstName || "there"},` },
    { type: "text", text: opening },
    { type: "details", rows: isCancelled ? rows.slice(0, 1) : rows },
    ...(interview.meeting_link && !isCancelled
      ? [{ type: "button" as const, label: "Join Interview", url: interview.meeting_link }]
      : []),
    ...(invitation && !isCancelled
      ? [{ type: "text" as const, text: "Open the attached invitation to add the interview to your calendar." }]
      : []),
  ];
  const page = { title: `${subject} ${title}`, blocks };
  const message = {
    to: guest.email,
    subject: page.title.replace(/\s+/g, " "),
    text: toPlainText(blocks),
    html: (await layOutEmail(page)).html,
    replyTo: sender?.email ?? undefined,
    invitation,
  };
  const problem = await emailCandidate(message, {
    ownerId: sender?.id ?? interview.created_by,
    candidateId: interview.submission!.candidate_id,
    submissionId: interview.submission_id,
    name: guest.name,
    source: "interview",
  });
  return !problem;
};

/** The same, without keeping the person waiting. */
export const emailInterviewLater = (id: string, occasion: Occasion, timeZone?: string, userId?: string) =>
  runInBackground("interview email", async () => {
    const [interview, sender] = await Promise.all([
      findInterview(id),
      userId ? User.findByPk(userId, { attributes: ["id", "email"] }) : null,
    ]);
    // One that is over, written down afterwards, is no news for the candidate.
    const isNews = interview && (occasion === "cancelled" || isStillPlanned(interview));
    if (isNews) await emailInterview(interview, occasion, timeZone, sender);
  });

const TOLD: (keyof Interview)[] = ["interview_type", "duration_minutes", "location", "meeting_link"];

/** What a change means for the candidate, if anything. An interview that is over changes nothing for them. */
export const occasionOf = (before: Interview, after: Interview): Occasion | undefined => {
  if (isStillPlanned(before) && after.status === "cancelled") return "cancelled";
  if (!isStillPlanned(after)) return undefined;
  if (before.status === "cancelled") return "scheduled";
  const isMoved = new Date(before.scheduled_at).getTime() !== new Date(after.scheduled_at).getTime();
  return isMoved || TOLD.some((name) => (before[name] || "") !== (after[name] || "")) ? "moved" : undefined;
};
