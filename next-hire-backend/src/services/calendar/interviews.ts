import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Op } from "sequelize";
import type { Transaction } from "sequelize";
import { PROBLEMS } from "../../automations/problems";
import type { RunProblem } from "../../automations/types";
import { CalendarAccount, CalendarEntry, Candidate, Interview, Job, sequelize, Submission } from "../../models";
import { appUrl } from "../../utils/appUrl";
import { runInBackground } from "../../utils/background";
import { logger } from "../../utils/logger";
import { isSignedIn, withCalendar } from "./accounts";
import { addEvent, changeEvent, isGoogleSetUp, readEvent, removeEvent, type Answer, type GoogleEvent } from "./google";

/**
 * Keeps interviews in the calendars of the recruiters who hold them. It
 * compares how an interview is now with what its calendar shows, so it doesn't
 * matter what changed or how often this runs.
 */

/** How long an interview may take to be saved after its Meet link was made. */
const SAVED_BY = 10 * 60_000;
const FIRST_WAIT = 5 * 60_000;
const LONGEST_WAIT = 24 * 3_600_000;
/** Then only the next change of the interview tries again. */
const MOST_TRIES = 12;
const AT_ONCE = 20;

type Planned = Pick<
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

const eventId = ({ id }: CalendarEntry) => id.replace(/-/g, "");

const isStillAhead = ({ status, scheduled_at, duration_minutes }: Interview) =>
  status === "scheduled" && new Date(scheduled_at).getTime() + duration_minutes * 60_000 > Date.now();

/** The calendar it belongs in: of the interviewer, otherwise of whoever scheduled it. */
const accountFor = async ({ interviewer_id, created_by }: Pick<Planned, "interviewer_id" | "created_by">) => {
  const accounts = await CalendarAccount.findAll({ where: { user_id: [interviewer_id, created_by] } });
  const of = (userId: string) => accounts.filter(isSignedIn).find((account) => account.user_id === userId);
  return of(interviewer_id) ?? of(created_by);
};

const describe = async (interview: Planned, entry: CalendarEntry): Promise<GoogleEvent> => {
  const submission = await Submission.findByPk(interview.submission_id, {
    attributes: ["id"],
    include: [
      { model: Job, as: "job", attributes: ["title", "company_name"] },
      { model: Candidate, as: "candidate", attributes: ["first_name", "last_name"] },
    ],
  });
  const { job, candidate } = submission ?? {};
  const name = [candidate?.first_name, candidate?.last_name].filter(Boolean).join(" ") || "Candidate";
  const start = new Date(interview.scheduled_at);
  const url = `${appUrl()}/dashboard/interviews/${interview.id}`;
  // Google shows its own link by itself.
  const link = interview.meeting_link === entry.link ? undefined : interview.meeting_link;
  return {
    id: eventId(entry),
    status: "confirmed",
    summary: `Interview: ${name} for ${job?.title ?? "a job"}`,
    description: [job?.company_name, link && `Join here: ${link}`, `Details: ${url}`].filter(Boolean).join("\n"),
    location: link || interview.location || "",
    start: { dateTime: start.toISOString() },
    end: { dateTime: new Date(start.getTime() + interview.duration_minutes * 60_000).toISOString() },
    source: { title: "The Next Hire", url },
  };
};

const fingerprintOf = (event: GoogleEvent) => createHash("sha256").update(JSON.stringify(event)).digest("hex");

/** Remembers when to try again, if that can help. */
const postpone = (entry: CalendarEntry, { code }: RunProblem) => {
  const tries = entry.tries + 1;
  const helps = !!PROBLEMS[code].passes && tries < MOST_TRIES;
  const wait = Math.min(FIRST_WAIT * 2 ** (tries - 1), LONGEST_WAIT);
  return entry.update({ tries, try_again_at: helps ? new Date(Date.now() + wait) : null });
};

/** Google makes the link a moment after the event. */
const waitForMeet = async (token: string, event: GoogleEvent) => {
  for (let attempt = 0; attempt < 3 && !event.hangoutLink; attempt++) {
    await sleep(500);
    const answer = await readEvent(token, event.id!);
    if (answer.problem) break;
    event = answer.value;
  }
  return event.hangoutLink;
};

/**
 * Puts an interview that is about to be saved in the calendar already, because
 * its Google Meet link has to be in all that is said about it. Undefined when
 * there is no calendar for it, or no link.
 */
export const bookMeeting = async (interview: Planned): Promise<string | undefined> => {
  try {
    const account = await accountFor(interview);
    if (!account) return undefined;
    const entry = await CalendarEntry.create({
      interview_id: interview.id,
      account_id: account.id,
      try_again_at: new Date(Date.now() + SAVED_BY),
    });
    const event = await describe(interview, entry);
    let link: string | undefined;
    const answer = await withCalendar(account, async (token) => {
      const added = await addEvent(token, event, true);
      if (!added.problem) link = await waitForMeet(token, { ...event, ...added.value });
      return added;
    });
    if (answer.problem) await postpone(entry, answer.problem);
    else await entry.update({ link, sent: fingerprintOf(event), try_again_at: null });
    return link;
  } catch (error) {
    // An interview is worth more than its calendar entry.
    logger.error("Could not book a Google Meet link", error);
    return undefined;
  }
};

const isAway = ({ status }: { status?: number }) => status === 404 || status === 410;

const takeAway = async (entry: CalendarEntry) => {
  const { account } = entry;
  // Without access there is nothing to be done about it.
  if (isSignedIn(account)) {
    const answer = await withCalendar(account, (token) => removeEvent(token, eventId(entry)));
    if (answer.problem && !isAway(answer)) return postpone(entry, answer.problem);
  }
  await entry.destroy();
};

const save = async (interview: Interview, entry: CalendarEntry, account: Parameters<typeof withCalendar>[0]) => {
  const event = await describe(interview, entry);
  const sent = fingerprintOf(event);
  if (entry.sent === sent) return entry.try_again_at ? entry.update({ try_again_at: null, tries: 0 }) : undefined;
  const hasOtherLink = !!entry.link && interview.meeting_link !== entry.link;
  const answer = await withCalendar(account, async (token): Promise<Answer<GoogleEvent>> => {
    const add = () => addEvent(token, event, false);
    const change = () => changeEvent(token, eventId(entry), event, hasOtherLink);
    const first = await (entry.sent ? change() : add());
    if (!first.problem) return first;
    if (entry.sent && isAway(first)) return add();
    // An earlier try did arrive, only its answer didn't.
    return !entry.sent && first.status === 409 ? change() : first;
  });
  if (answer.problem) return postpone(entry, answer.problem);
  return entry.update({ sent, tries: 0, try_again_at: null, ...(hasOtherLink && { link: null }) });
};

const syncNow = async (interviewId: string) => {
  const [interview, entry] = await Promise.all([
    Interview.findByPk(interviewId),
    CalendarEntry.findOne({
      where: { interview_id: interviewId },
      include: [{ model: CalendarAccount, as: "account" }],
    }),
  ]);
  if (!interview || interview.status === "cancelled") return entry ? takeAway(entry) : undefined;
  // One that is over stays in the calendar as it was.
  if (!isStillAhead(interview)) return entry?.try_again_at ? entry.update({ try_again_at: null }) : undefined;

  const account = await accountFor(interview);
  if (entry && account?.id === entry.account_id) return save(interview, entry, account);
  if (entry) {
    // Somebody else holds it now. A calendar we can't enter keeps it, until there is another one for it.
    if (!account && !isSignedIn(entry.account)) return;
    await takeAway(entry);
    if (await CalendarEntry.findByPk(entry.id)) return;
  }
  if (!account) return;
  await save(interview, await CalendarEntry.create({ interview_id: interviewId, account_id: account.id }), account);
};

/** One at a time for each interview, so that two changes can't overtake each other. */
const running = new Map<string, Promise<unknown>>();

export const syncInterview = (interviewId: string): Promise<unknown> => {
  if (!isGoogleSetUp()) return Promise.resolve();
  const before = running.get(interviewId) ?? Promise.resolve();
  const next = before
    .then(() => syncNow(interviewId))
    .catch((error) => logger.error(`Could not update the calendar entry of interview ${interviewId}`, error))
    .finally(() => running.get(interviewId) === next && running.delete(interviewId));
  running.set(interviewId, next);
  return next;
};

const syncAll = async (ids: string[]) => {
  for (const id of ids) await syncInterview(id);
};

/** After someone connected a calendar: what they planned before goes in too. */
export const syncInterviewsOf = async (userId: string) => {
  const interviews = await Interview.findAll({
    where: {
      status: "scheduled",
      scheduled_at: { [Op.gt]: new Date() },
      [Op.or]: [{ interviewer_id: userId }, { created_by: userId }],
    },
    attributes: ["id"],
  });
  await syncAll(interviews.map(({ id }) => id));
};

/** What didn't work before, and entries whose interview went away with its job or submission. */
export const syncDue = async () => {
  if (!isGoogleSetUp()) return;
  const now = Date.now();
  const due = await CalendarEntry.findAll({
    where: { try_again_at: { [Op.lte]: new Date(now) } },
    order: [["try_again_at", "ASC"]],
    limit: AT_ONCE,
  });
  const orphans = await CalendarEntry.findAll({
    where: {
      created_at: { [Op.lt]: new Date(now - SAVED_BY) },
      try_again_at: null,
      tries: { [Op.lt]: MOST_TRIES },
      interview_id: { [Op.notIn]: sequelize.literal("(SELECT id FROM interviews)") },
    },
    limit: AT_ONCE,
  });
  await syncAll([...due, ...orphans].map(({ interview_id }) => interview_id));
};

/** Follows every change of an interview, wherever in the app it is made. */
export const startFollowingInterviews = () => {
  const follow = ({ id }: Interview, { transaction }: { transaction?: Transaction | null }) => {
    const sync = () => runInBackground("calendar", () => syncInterview(id));
    // Before the outermost transaction ends, nobody else can see the change.
    const outermost =
      (transaction as (Transaction & { parent?: Transaction }) | null | undefined)?.parent ?? transaction;
    if (outermost) outermost.afterCommit(sync);
    else sync();
  };
  Interview.addHook("afterSave", "calendar", (interview, options) => follow(interview as Interview, options));
  Interview.addHook("afterDestroy", "calendar", (interview, options) => follow(interview as Interview, options));
};
