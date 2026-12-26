import assert from "node:assert/strict";
import { test } from "node:test";
import { startMailServer, startServer } from "./helpers.mjs";

const { mails: sent, settings } = await startMailServer();
const { call, get, newAccount, origin, runSql, recruiter, candidate } = await startServer(settings);

/** The interviewer gets emails too, which have a test of their own. */
const isTo = (receiver) => (mail) => new RegExp(`^To: ${receiver}`, "im").test(mail);
const mailsTo = (receiver) => sent.filter(isTo(receiver));

const HOUR = 3_600_000;
const zone = { time_zone: "Asia/Kolkata" };

/** The newest mail and the calendar file in it, once `count` have come in. */
const mail = async (count, receiver = "candidate") => {
  for (let attempt = 0; mailsTo(receiver).length < count && attempt < 100; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(mailsTo(receiver).length, count);
  const text = mailsTo(receiver).at(-1);
  const [, encoded] = text.match(/Content-Type: text\/calendar[^]*?\r\n\r\n([^]*?)\r\n--/) ?? [];
  const isBase64 = encoded && !encoded.includes("BEGIN:");
  const quotedBytes = (part) => Buffer.from(part.replace(/=/g, ""), "hex").toString();
  const file = isBase64
    ? Buffer.from(encoded, "base64").toString()
    : encoded?.replace(/=\r\n/g, "").replace(/(=[0-9A-F]{2})+/g, quotedBytes);
  return {
    text: text.replace(/=\r\n/g, ""),
    file,
    line: (name) =>
      file
        .replace(/\r\n /g, "")
        .match(new RegExp(`^${name}[^:\r\n]*:(.*)$`, "m"))?.[1]
        .trim(),
  };
};

const schedule = async (more = {}) => {
  const job = await get(recruiter, "/recruiter/jobs", {
    json: {
      title: "Analyst; data, süd",
      description: "Text",
      company_name: "Secret client",
      location: "Pune",
      job_type: "full_time",
      status: "active",
    },
  });
  const { submission_id } = await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} });
  sent.length = 0;
  const json = { submission_id, interview_type: "phone", scheduled_at: "2035-03-01T09:30:00.000Z", ...zone, ...more };
  return (await get(recruiter, "/interviews", { json })).interview;
};
const change = (id, json) => get(recruiter, `/interviews/${id}`, { method: "PUT", json: { ...json, ...zone } });

test("the calendar follows when an interview is planned, moved and cancelled", async () => {
  const { id } = await schedule();
  const first = await mail(1);
  assert.match(first.text, /^To: candidate/im);
  assert.match(first.text, /^Reply-To: recruiter/im);
  assert.match(first.text, /March 1, 2035 at 3:00.PM (GMT\+5:30|IST)/);
  assert.equal(first.line("METHOD"), "REQUEST");
  // In the time zone of the recruiter, so that no mail program shows UTC.
  assert.match(first.file, /^DTSTART;TZID=Asia\/Kolkata:20350301T150000\r$/m);
  assert.match(first.file, /^DTEND;TZID=Asia\/Kolkata:20350301T160000\r$/m);
  assert.equal(first.line("TZOFFSETTO"), "+0530");
  assert.equal(first.line("SUMMARY"), "Interview for Analyst\\; data\\, süd");
  assert(!first.text.includes("Secret client"), "the client stays unnamed");

  // Notes are not for the candidate, so they hear nothing.
  await change(id, { notes: "Ask about SQL" });
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await change(id, { scheduled_at: "2035-03-02T09:30:00.000Z" });
  const moved = await mail(2);
  assert.match(moved.text, /^Subject: .*Updated/im);
  assert.equal(moved.line("UID"), first.line("UID"));
  assert(Number(moved.line("SEQUENCE")) > Number(first.line("SEQUENCE")));
  assert.match(moved.file, /^DTSTART;TZID=Asia\/Kolkata:20350302T150000\r$/m);

  const file = await call(recruiter, `/interviews/${id}/calendar`);
  assert.equal(file.status, 200);

  await change(id, { status: "cancelled" });
  const cancelled = await mail(3);
  assert.equal(cancelled.line("METHOD"), "CANCEL");
  assert.equal(cancelled.line("STATUS"), "CANCELLED");
  assert.equal(cancelled.line("UID"), first.line("UID"));
  assert.equal((await call(recruiter, `/interviews/${id}/calendar`)).status, 409);

  // It is known to be cancelled, so deleting it says nothing new.
  await get(recruiter, `/interviews/${id}`, { method: "DELETE" });
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(mailsTo("candidate").length, 3);
});

test("deleting a planned interview cancels it, and a past one tells nobody", async () => {
  const { id } = await schedule();
  await mail(1);
  await get(recruiter, `/interviews/${id}/send-reminder`, { json: zone });
  assert.match((await mail(2)).text, /^Subject: .*Reminder/im);
  await get(recruiter, `/interviews/${id}`, { method: "DELETE", json: zone });
  assert.equal((await mail(3)).line("METHOD"), "CANCEL");

  const past = await schedule({ scheduled_at: new Date(Date.now() - 5 * HOUR).toISOString() });
  sent.length = 0;
  await change(past.id, { status: "cancelled" });
  await get(recruiter, `/interviews/${past.id}`, { method: "DELETE" });
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(sent.length, 0);
});

test("the interviewer gets invitations too, which follow every change and move to the next one", async () => {
  const colleague = await newAccount("recruiter");
  const { id } = await schedule();
  const first = await mail(1, "recruiter_demo");
  assert.match(first.text, /^Subject: .*New_interview/im);
  assert.equal(first.line("METHOD"), "REQUEST");
  assert.equal(first.line("SUMMARY"), "Interview: Carl Candidate for Analyst\\; data\\, süd");
  assert.match(first.line("DESCRIPTION"), /Secret client/);
  assert.match(first.file.replace(/\r\n /g, ""), /^ATTENDEE.*recruiter_demo@/m);
  assert.notEqual(first.line("UID"), (await mail(1)).line("UID"), "apart from the candidate's");

  await change(id, { notes: "Ask about SQL" });
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await change(id, { scheduled_at: "2035-03-02T09:30:00.000Z" });
  const moved = await mail(2, "recruiter_demo");
  assert.equal(moved.line("UID"), first.line("UID"));
  assert(Number(moved.line("SEQUENCE")) > Number(first.line("SEQUENCE")));

  await change(id, { interviewer_id: colleague.user.id });
  const away = await mail(3, "recruiter_demo");
  assert.match(away.text, /^Subject: .*Reassigned/im);
  assert.equal(away.line("METHOD"), "CANCEL");
  const theirs = await mail(1, colleague.email);
  assert.equal(theirs.line("METHOD"), "REQUEST");
  assert.match(theirs.text, /^Reply-To: recruiter_demo/im);

  // What is over is not taken out of the calendar.
  await change(id, { status: "completed" });
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(mailsTo(colleague.email).length, 1);
});

test("a calendar link shows the interviews someone holds, until it is replaced or turned off", async () => {
  const { id } = await schedule({ duration_minutes: 45 });
  await mail(1, "recruiter_demo");
  assert.equal((await get(recruiter, "/calendar-account/link")).url, null);
  const { url } = await get(recruiter, "/calendar-account/link", { method: "POST" });
  assert(url.startsWith(`${origin}/api/v1/calendar-feed/`));
  const read = async (address = url) => {
    const reply = await fetch(address);
    return { status: reply.status, type: reply.headers.get("content-type"), text: await reply.text() };
  };
  const cardOf = async () => (await get(recruiter, "/integrations")).integrations.find((one) => one.by === "link");
  assert.equal((await cardOf()).accounts[0].state, "untested");
  const { status, type, text } = await read();
  assert.equal(status, 200);
  assert.match(type, /text\/calendar/);
  const entry = text.split("BEGIN:VEVENT").find((part) => part.includes(id));
  assert.match(entry, /^DTSTART:20350301T093000Z\r$/m);
  assert.match(entry, /^DTEND:20350301T101500Z\r$/m);
  assert.match(entry, /^SUMMARY:Interview: Carl Candidate for Analyst/m);
  assert.equal((await cardOf()).accounts[0].state, "connected");

  // This one came by email before the calendar read the link, so the email goes on following it.
  await change(id, { duration_minutes: 30 });
  assert.equal((await mail(2, "recruiter_demo")).line("METHOD"), "REQUEST");
  // The calendar has the next one by itself, so nothing is said to the one who planned it.
  await runSql("UPDATE calendar_links SET read_since = '2020-01-01 00:00:00.000 +00:00'");
  await change(id, { scheduled_at: "2035-03-03T09:30:00.000Z" });
  await mail(3);
  assert.equal(mailsTo("recruiter_demo").length, 2);
  assert.match((await read()).text, /DTSTART:20350303T093000Z/);
  await change(id, { status: "cancelled" });
  assert(!(await read()).text.includes(id));

  const { url: second } = await get(recruiter, "/calendar-account/link", { method: "POST" });
  assert.equal((await read()).status, 404);
  assert.equal((await read(second)).status, 200);
  await get(recruiter, "/calendar-account/link", { method: "DELETE" });
  assert.equal((await read(second)).status, 404);
  assert.equal((await call(candidate, "/calendar-account/link")).status, 403);
});

test("another interview of the interviewer is a time that is taken, the planned one isn't", async () => {
  const start = "2035-06-01T09:00:00.000Z";
  const one = await schedule({ scheduled_at: start, duration_minutes: 60 });
  const two = await schedule({ scheduled_at: "2035-06-01T09:30:00.000Z", duration_minutes: 60 });
  const three = await schedule({ scheduled_at: "2035-06-01T13:00:00.000Z", duration_minutes: 30 });
  const busy = async ({ submission_id }) =>
    (await get(recruiter, `/submissions/${submission_id}/busy-times?from=2035-06-01T00:00:00Z&to=2035-06-02T00:00:00Z`))
      .busy;
  const afternoon = { start: "2035-06-01T13:00:00.000Z", end: "2035-06-01T13:30:00.000Z" };
  assert.deepEqual(await busy(two), [{ start, end: "2035-06-01T10:00:00.000Z" }, afternoon]);
  // Those that overlap are one.
  assert.deepEqual(await busy(three), [{ start, end: "2035-06-01T10:30:00.000Z" }]);
  await change(one.id, { status: "cancelled" });
  assert.equal((await busy(three))[0].start, "2035-06-01T09:30:00.000Z");
});
