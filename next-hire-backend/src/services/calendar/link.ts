import { Op } from "sequelize";
import { decrypt, hashOf, newAddressKey } from "../../automations/secrets";
import { findTeamMember } from "../../automations/people";
import { CalendarLink, Interview, Submission } from "../../models";
import { writeCalendar } from "../../utils/calendarInvitation";
import { appointmentOf, SUBMISSION_FACTS } from "./appointment";

/*
 * A private address with someone's interviews, which Google, Outlook and Apple
 * Calendar read by themselves. Who knows the address sees them, so its end is a
 * secret, and a new one closes the old.
 */

const DAY = 86_400_000;
const PAST = 60 * DAY;
const MOST = 1000;
/** Calendars read it at least once a day. After a week without, nobody has it any more. */
const IN_USE = 7 * DAY;

export const findLink = (user_id: string) => CalendarLink.findOne({ where: { user_id } });

/** A new address, which closes the one before. */
export const replaceLink = async (user_id: string) => {
  const [link, isNew] = await CalendarLink.findOrCreate({
    where: { user_id },
    defaults: { user_id, ...newAddressKey() },
  });
  return isNew ? link : link.update({ ...newAddressKey(), last_read_at: null });
};

export const removeLink = (user_id: string) => CalendarLink.destroy({ where: { user_id } });

export const linkAt = (base: string, { key }: CalendarLink) => `${base}/${decrypt(key)}.ics`;

/** Whether a calendar reads it. */
export const isRead = (link?: CalendarLink | null): link is CalendarLink =>
  !!link?.last_read_at && Date.now() - new Date(link.last_read_at).getTime() < IN_USE;

/** The interviews that someone holds, as a calendar. Undefined when there is no such address. */
export const readLink = async (key: string): Promise<string | undefined> => {
  const link = await CalendarLink.findOne({ where: { key_hash: hashOf(key) } });
  // It ends with the account.
  if (!link || !(await findTeamMember(link.user_id))) return undefined;
  const interviews = await Interview.findAll({
    where: {
      interviewer_id: link.user_id,
      status: { [Op.ne]: "cancelled" },
      scheduled_at: { [Op.gte]: new Date(Date.now() - PAST) },
    },
    include: [{ model: Submission, as: "submission", ...SUBMISSION_FACTS }],
    order: [["scheduled_at", "ASC"]],
    limit: MOST,
  });
  const now = new Date();
  await link.update({ last_read_at: now, ...((!isRead(link) || !link.read_since) && { read_since: now }) });
  return writeCalendar(
    "The Next Hire Interviews",
    interviews.map((one) => appointmentOf(one, one.submission, new Date(one.updated_at))),
  );
};
