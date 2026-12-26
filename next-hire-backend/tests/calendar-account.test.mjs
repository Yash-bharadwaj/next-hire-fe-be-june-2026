import assert from "node:assert/strict";
import { after, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { startGoogle } from "./googleStandIn.mjs";
import { startMailServer, startServer } from "./helpers.mjs";

const google = await startGoogle();
after(() => google.close());
const { mails, settings } = await startMailServer();
const { call, get, newAccount, runSql, recruiter, candidate } = await startServer({ ...settings, ...google.settings });
const {
  token: other,
  user: { id: otherId },
} = await newAccount("recruiter");

const eventually = async (check, what) => {
  for (let attempt = 0; attempt < 60; attempt++) {
    const found = await check();
    if (found) return found;
    await sleep(100);
  }
  assert.fail(`never happened: ${what}`);
};
/** What a calendar shows of the interview that these tests are about. The demo has some more. */
const eventsOf = (email = "rita@example.com") =>
  [...(google.calendars[email]?.values() ?? [])].filter(({ source }) => source.url.endsWith(interview.id));

const signIn = async (token) => {
  const { url } = await get(token, "/calendar-account/sign-in", { method: "POST" });
  const { searchParams } = google.agree(url);
  return { code: searchParams.get("code"), state: searchParams.get("state") };
};
const connect = async (token = recruiter) => call(token, "/calendar-account", { json: await signIn(token) });
const cardOf = async (token = recruiter) =>
  (await get(token, "/integrations")).integrations.find(({ key }) => key === "google-calendar");

const job = await get(recruiter, "/recruiter/jobs", {
  json: {
    title: "Analyst",
    description: "Text",
    company_name: "Harbor",
    location: "Pune",
    job_type: "full_time",
    status: "active",
  },
});
const { submission_id } = await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} });
const inDays = (days) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + days * 86_400_000).toISOString();
const planned = { submission_id, interview_type: "video", duration_minutes: 45 };
let interview;
const change = (json) => get(recruiter, `/interviews/${interview.id}`, { method: "PUT", json });

test("the sign-in only counts for the one who started it, and with both rights", async () => {
  assert.deepEqual((await cardOf()).accounts, []);
  const started = await signIn(recruiter);
  assert.equal((await call(other, "/calendar-account", { json: started })).status, 400);
  google.leavesOut = "calendar.freebusy";
  const partly = await connect();
  assert.equal(partly.status, 400);
  assert.match(partly.body.message, /Both boxes/);
  google.leavesOut = "";
  assert.equal((await call(candidate, "/calendar-account/sign-in", { method: "POST" })).status, 403);
});

test("without a calendar an interview gets its own meeting room, and connecting adds it", async () => {
  ({ interview } = await get(recruiter, "/interviews", { json: { ...planned, scheduled_at: inDays(2) } }));
  assert.match(interview.meeting_link, /meet\.jit\.si/);
  assert.equal((await connect()).status, 200);
  const [event] = await eventually(() => eventsOf().length && eventsOf(), "the interview in the calendar");
  assert.equal(event.summary, `Interview: Carl Candidate for Analyst`);
  assert.equal(event.location, interview.meeting_link);
  assert.equal(event.start.dateTime, interview.scheduled_at);
  const [account] = (await cardOf()).accounts;
  assert.deepEqual([account.name, account.state], ["rita@example.com", "connected"]);
});

test("a cancelled interview disappears, and a new one has a Google Meet link everywhere", async () => {
  await change({ status: "cancelled" });
  await eventually(() => eventsOf().length === 0, "the event is gone");
  ({ interview } = await get(recruiter, "/interviews", { json: { ...planned, scheduled_at: inDays(3) } }));
  assert.match(interview.meeting_link, /^https:\/\/meet\.google\.com\//);
  await eventually(() => mails.some((mail) => mail.includes("meet.google.com")), "the link in the email");
  const [event] = eventsOf();
  assert.equal(event.hangoutLink, interview.meeting_link);
  // Google shows its own link already.
  assert.equal(event.location, "");
});

test("the calendar follows a change, once for each, and a link of another service replaces Meet", async () => {
  await sleep(300);
  const before = google.calls.length;
  await change({ notes: "Ask about dates" });
  await sleep(300);
  assert.equal(google.calls.length, before, "a note is nothing for the calendar");
  await change({ scheduled_at: inDays(4), duration_minutes: 30 });
  const event = await eventually(() => eventsOf().find(({ start }) => start.dateTime === inDays(4)), "the new time");
  assert.equal(new Date(event.end.dateTime) - new Date(event.start.dateTime), 30 * 60_000);
  assert(event.hangoutLink);
  await change({ meeting_link: "https://zoom.us/j/1" });
  await eventually(() => eventsOf()[0].location === "https://zoom.us/j/1", "the other link");
  assert.equal(eventsOf()[0].hangoutLink, undefined);
});

test("busy times are for the person and those on the same job", async () => {
  google.busy = [{ start: inDays(1), end: inDays(1.1) }];
  // Not up to the second day: the interview of the demo data is there, a few seconds more or less.
  const times = `from=${inDays(1)}&to=${inDays(1.9)}`;
  const busy = async (more = "") =>
    (await get(recruiter, `/submissions/${submission_id}/busy-times?${times}${more}`)).busy;
  assert.deepEqual(await busy(), google.busy);
  assert.deepEqual(await busy(`&interviewer_id=${otherId}`), []);
  assert.equal((await call(other, `/submissions/${submission_id}/busy-times?${times}`)).status, 403);
  assert.equal((await call(recruiter, `/submissions/${submission_id}/busy-times?from=x&to=y`)).status, 400);
  const { test: result } = await get(recruiter, "/integrations/google-calendar/test", { method: "POST" });
  assert.equal(result.problem, null);
});

test("the interview moves to the calendar of a new interviewer", async () => {
  google.email = "olga@example.com";
  assert.equal((await connect(other)).status, 200);
  await change({ interviewer_id: otherId });
  await eventually(() => eventsOf("olga@example.com").length === 1 && eventsOf().length === 0, "the other calendar");
  const me = interview.created_by;
  await change({ interviewer_id: me });
  await eventually(() => eventsOf().length === 1 && eventsOf("olga@example.com").length === 0, "back again");
  google.email = "rita@example.com";
});

test("a failure at Google never stops the app, and is made up for later", async () => {
  google.failures.push({ status: 503 });
  await change({ scheduled_at: inDays(5) });
  const isPutOff = async () => (await runSql("SELECT id FROM calendar_entries WHERE tries > 0")).length > 0;
  await eventually(isPutOff, "the first try");
  assert.notEqual(eventsOf()[0].start.dateTime, inDays(5));
  await runSql("UPDATE calendar_entries SET try_again_at = '2020-01-01 00:00:00.000 +00:00'");
  await eventually(() => eventsOf()[0].start.dateTime === inDays(5), "the second try");
});

test("when Google ends the access the person is told, and signing in again catches up", async () => {
  await get(recruiter, "/calendar-account", { method: "DELETE" });
  assert(google.calls.includes("POST /revoke"));
  assert.deepEqual((await cardOf()).accounts, []);
  await change({ scheduled_at: inDays(6) });
  assert.equal((await connect()).status, 200);
  await eventually(() => eventsOf()[0].start.dateTime === inDays(6), "the change in the meantime");
  assert.equal(eventsOf().length, 1);

  // A new sign-in, so that the app has to ask Google for a pass again.
  google.signedOut.add("rita@example.com");
  await runSql("UPDATE calendar_accounts SET last_used_at = NULL");
  await get(recruiter, "/calendar-account", { method: "DELETE" });
  const again = await signIn(recruiter);
  await get(recruiter, "/calendar-account", { json: again });
  google.signedOut.add("rita@example.com");
  await change({ scheduled_at: inDays(7) });
  const told = await eventually(async () => {
    const { accounts } = await cardOf();
    return accounts[0]?.state === "attention" && accounts[0];
  }, "the card says so");
  assert.match(told.problem.advice, /Connect it again/);
});

test("deleting an interview takes it out of the calendar", async () => {
  assert.equal((await connect()).status, 200);
  await eventually(() => eventsOf()[0]?.start.dateTime === inDays(7), "the interview is there");
  await call(recruiter, `/interviews/${interview.id}`, { method: "DELETE" });
  await eventually(() => eventsOf().length === 0, "the event is gone");
});
