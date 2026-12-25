/*
 * Writes the file that calendars understand (iCalendar, RFC 5545). Mail programs
 * show it as an invitation. The same `id` with a higher `version` moves or
 * cancels what is in the calendar already.
 */

export interface Appointment {
  id: string;
  version: number;
  title: string;
  start: Date;
  minutes: number;
  /** An address, or the link of an online meeting. */
  place?: string;
  link?: string;
  notes?: string;
  isCancelled?: boolean;
  organizer: CalendarPerson;
  /** Left out for a file that someone saves in their own calendar. */
  guest?: CalendarPerson;
}

interface CalendarPerson {
  name: string;
  email: string;
}

export interface Invitation {
  method: "REQUEST" | "CANCEL" | "PUBLISH";
  content: string;
}

/** Signs that mean something in the file itself. */
const plain = (text: string) =>
  text
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\r\n|\r|\n/g, "\\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f]/g, " ");

/** A name stands between quotes, where nothing can be escaped. */
const quoted = (text: string) =>
  `"${text
    // eslint-disable-next-line no-control-regex
    .replace(/["\x00-\x1f\x7f]/g, " ")
    .trim()}"`;

const person = (kind: string, { name, email }: CalendarPerson) =>
  `${kind};CN=${quoted(name)}:mailto:${email.replace(/[\s;,]/g, "")}`;

const moment = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");

const LONGEST_LINE = 74;

/** A line has at most 75 bytes. The rest goes on after a space, never in the middle of a letter. */
const fold = (line: string): string => {
  const parts: string[] = [];
  let part = "";
  for (const letter of line) {
    if (Buffer.byteLength(part + letter) > LONGEST_LINE) {
      parts.push(part);
      part = "";
    }
    part += letter;
  }
  return [...parts, part].join("\r\n ");
};

export const writeInvitation = (appointment: Appointment): Invitation => {
  const { id, version, title, start, minutes, place, link, notes, isCancelled, organizer, guest } = appointment;
  const method = isCancelled ? "CANCEL" : guest ? "REQUEST" : "PUBLISH";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//The Next Hire//Interviews//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:${id}@thenexthire`,
    `SEQUENCE:${version}`,
    `DTSTAMP:${moment(new Date())}`,
    `DTSTART:${moment(start)}`,
    `DTEND:${moment(new Date(start.getTime() + minutes * 60_000))}`,
    `SUMMARY:${plain(title)}`,
    ...(place ? [`LOCATION:${plain(place)}`] : []),
    ...(link && /^https?:\/\/\S+$/i.test(link) ? [`URL:${link}`] : []),
    ...(notes ? [`DESCRIPTION:${plain(notes)}`] : []),
    `STATUS:${isCancelled ? "CANCELLED" : "CONFIRMED"}`,
    "TRANSP:OPAQUE",
    person("ORGANIZER", organizer),
    ...(guest ? [person("ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE", guest)] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return { method, content: `${lines.map(fold).join("\r\n")}\r\n` };
};
