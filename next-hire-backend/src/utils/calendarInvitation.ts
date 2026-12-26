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
  /** Where the time is meant, such as "Asia/Kolkata". Some mail programs show UTC without it. */
  timeZone?: string;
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

/** How far a time zone is ahead of UTC at a moment, in minutes. */
const offsetAt = (date: Date, timeZone: string) => {
  const part = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(date)
    .find(({ type }) => type === "timeZoneName")!.value;
  const [, sign, hours, minutes] = /([+-])(\d{2}):(\d{2})/.exec(part) ?? [];
  return sign ? (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) : 0;
};

/** From when to when, and the time zone that this is written in. */
const period = (start: Date, end: Date, timeZone?: string) => {
  const offset = timeZone ? offsetAt(start, timeZone) : 0;
  // The rare one that lasts while the clocks change is written in UTC.
  if (!timeZone || offset !== offsetAt(end, timeZone)) {
    return { zone: [], times: [`DTSTART:${moment(start)}`, `DTEND:${moment(end)}`] };
  }
  const local = (date: Date) => moment(new Date(date.getTime() + offset * 60_000)).slice(0, -1);
  const ahead = Math.abs(offset);
  const two = (number: number) => String(number).padStart(2, "0");
  const written = `${offset < 0 ? "-" : "+"}${two(Math.floor(ahead / 60))}${two(ahead % 60)}`;
  return {
    zone: [
      "BEGIN:VTIMEZONE",
      `TZID:${timeZone}`,
      "BEGIN:STANDARD",
      "DTSTART:19700101T000000",
      `TZOFFSETFROM:${written}`,
      `TZOFFSETTO:${written}`,
      "END:STANDARD",
      "END:VTIMEZONE",
    ],
    times: [`DTSTART;TZID=${timeZone}:${local(start)}`, `DTEND;TZID=${timeZone}:${local(end)}`],
  };
};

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

const HEAD = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//The Next Hire//Interviews//EN", "CALSCALE:GREGORIAN"];

const fileOf = (lines: string[]) => `${[...HEAD, ...lines, "END:VCALENDAR"].map(fold).join("\r\n")}\r\n`;

const describe = (appointment: Appointment) => {
  const { id, version, title, start, minutes, timeZone, place, link, notes, isCancelled, organizer, guest } =
    appointment;
  const { zone, times } = period(start, new Date(start.getTime() + minutes * 60_000), timeZone);
  const event = [
    "BEGIN:VEVENT",
    `UID:${id}@thenexthire`,
    `SEQUENCE:${version}`,
    `DTSTAMP:${moment(new Date())}`,
    ...times,
    `SUMMARY:${plain(title)}`,
    ...(place ? [`LOCATION:${plain(place)}`] : []),
    ...(link && /^https?:\/\/\S+$/i.test(link) ? [`URL:${link}`] : []),
    ...(notes ? [`DESCRIPTION:${plain(notes)}`] : []),
    `STATUS:${isCancelled ? "CANCELLED" : "CONFIRMED"}`,
    "TRANSP:OPAQUE",
    person("ORGANIZER", organizer),
    ...(guest ? [person("ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE", guest)] : []),
    "END:VEVENT",
  ];
  return { zone, event };
};

export const writeInvitation = (appointment: Appointment): Invitation => {
  const { zone, event } = describe(appointment);
  const method = appointment.isCancelled ? "CANCEL" : appointment.guest ? "REQUEST" : "PUBLISH";
  return { method, content: fileOf([`METHOD:${method}`, ...zone, ...event]) };
};

/** A whole calendar, which other calendars read again and again. Its times are in UTC, which each one translates. */
export const writeCalendar = (name: string, appointments: Omit<Appointment, "timeZone" | "guest">[]): string =>
  fileOf([
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${plain(name)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...appointments.flatMap((appointment) => describe(appointment).event),
  ]);
