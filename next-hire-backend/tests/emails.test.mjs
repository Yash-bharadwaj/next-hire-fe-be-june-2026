import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { PASSWORD, startMailServer, startServer, TEST_OTP } from "./helpers.mjs";

/** Stands in for Gemini. */
const asked = [];
const ai = createServer((request, reply) => {
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    const question = JSON.parse(body);
    if (!question.systemInstruction) return reply.writeHead(404).end();
    asked.push(JSON.stringify(question.contents));
    const text = JSON.stringify({ subject: "Your start", text: "Hi Carl,\n\nwhen can you start?" });
    reply.writeHead(200, { "content-type": "application/json" });
    reply.end(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
  });
});
await new Promise((resolve) => ai.listen(0, "127.0.0.1", resolve));
after(() => ai.close());

const { mails, settings } = await startMailServer();
const { call, get, newAccount, runSql, recruiter, candidate } = await startServer({
  ...settings,
  GEMINI_API_KEY: "only-for-tests",
  GEMINI_BASE_URL: `http://127.0.0.1:${ai.address().port}`,
  AUTOMATION_EMAILS_PER_DAY: "4",
});
const other = await newAccount("recruiter");
const plain = (mail) => mail.replace(/=\r\n/g, "").replaceAll("=3D", "=");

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
const { submission } = await get(recruiter, `/submissions/${submission_id}`);
const about = { candidate_id: submission.candidate_id, submission_id };
const list = (query = "", token = recruiter) => get(token, `/emails${query}`);

test("a written email reaches the candidate and is kept", async () => {
  const { receiver } = await get(recruiter, `/emails/receivers/${about.candidate_id}`);
  assert.deepEqual([receiver.has_email, receiver.has_stopped], [true, false]);
  assert.deepEqual(receiver.applications[0], { id: submission_id, label: "Analyst · Harbor" });

  const words = { subject: " Hello \n there ", text: "Hi Carl,\n\n<b>good</b> news." };
  assert.equal((await call(recruiter, "/emails", { json: { ...about, ...words, text: " " } })).status, 400);
  assert.equal((await call(recruiter, "/emails", { json: { ...about, ...words } })).status, 201);
  const mail = plain(mails.at(-1));
  assert.match(mail, /^Subject: Hello there/im);
  assert.match(mail, /^Reply-To: recruiter/im);
  assert.match(mail, /List-Unsubscribe:/);
  assert.match(mail, /&lt;b&gt;good&lt;\/b&gt; news/);

  const { sent_emails, folders } = await list();
  assert.deepEqual(folders, { sent: 1, failed: 0, starred: 0, archived: 0 });
  const [{ subject, text, source, job_title, problem }] = sent_emails;
  assert.deepEqual(
    [subject, text, source, job_title, problem],
    ["Hello there", words.text, "written", "Analyst", null],
  );
  assert.equal(sent_emails[0].owner_id, undefined);
});

test("everyone sees and changes only their own emails", async () => {
  const [{ id }] = (await list()).sent_emails;
  assert.equal((await list("", other.token)).sent_emails.length, 0);
  const change = (token, json) => call(token, `/emails/${id}`, { method: "PUT", json });
  assert.equal((await change(other.token, { is_starred: true })).status, 403);
  assert.equal((await change(recruiter, { is_starred: "yes" })).status, 400);
  assert.equal((await change(recruiter, { is_starred: true })).status, 200);
  assert.equal((await list("?folder=starred")).sent_emails.length, 1);
  assert.equal((await change(recruiter, { is_archived: true })).status, 200);
  const { sent_emails, folders } = await list("?folder=archived&search=hello&source=written");
  assert.equal(sent_emails.length, 1);
  assert.deepEqual(folders, { sent: 0, failed: 0, starred: 0, archived: 1 });
  assert.equal((await list("?folder=archived&source=event")).sent_emails.length, 0);
  assert.equal((await call(recruiter, "/emails?folder=inbox")).status, 400);
});

test("an email starts from a template or from the AI", async () => {
  const { template } = await get(recruiter, "/automation-templates", {
    json: {
      kind: "email",
      module: "submission",
      name: "Next steps",
      title: "About {{job.title}}",
      content: { blocks: [{ type: "text", text: "Dear {{candidate.first_name}}, {{candidate.phone}}" }] },
    },
  });
  const draft = (json) => call(recruiter, "/emails/draft", { json: { template_id: template.id, ...json } });
  const filled = await draft(about);
  assert.equal(filled.status, 200, filled.text);
  const { subject, text, missing } = JSON.parse(filled.text).data.draft;
  assert.equal(subject, "About Analyst");
  assert.match(text, /^Dear Carl/);
  assert(Array.isArray(missing));
  // Without a job there is nothing to fill it with, and the job has to be one of the candidate's.
  assert.equal((await draft({ candidate_id: about.candidate_id })).status, 400);
  assert.equal((await draft({ ...about, submission_id: job.id })).status, 400);

  const { draft: written } = await get(recruiter, "/emails/draft-with-ai", {
    json: { ...about, wish: "Ask for a start" },
  });
  assert.deepEqual(written, { subject: "Your start", text: "Hi Carl,\n\nwhen can you start?" });
  assert.match(asked.at(-1), /Ask for a start/);
  assert.equal(mails.filter((mail) => /start/.test(mail)).length, 0);
});

test("someone with one name is saved, and addressed without a gap", async () => {
  const { candidate: person } = await get(recruiter, "/candidate-search", {
    json: { first_name: "Sai", email: "sai@example.com" },
  });
  await get(recruiter, `/candidate-search/${person.id}`, {
    method: "PUT",
    json: { first_name: "Sai", last_name: "", salary_currency: "INR" },
  });
  await get(recruiter, `/recruiter/jobs/${job.id}/source-candidates`, { json: { candidate_ids: [person.id] } });
  const { submissions } = await get(recruiter, "/submissions?limit=50");
  const theirs = submissions.find(({ candidate_id }) => candidate_id === person.id);
  const { template } = await get(recruiter, "/automation-templates", {
    json: {
      name: "Hello",
      kind: "email",
      module: "submission",
      title: "For {{candidate.first_name}} {{candidate.last_name}}",
      content: { blocks: [{ type: "text", text: "Dear {{candidate.first_name}} {{candidate.last_name}}, hello" }] },
    },
  });
  const { draft } = await get(recruiter, "/emails/draft", {
    json: { template_id: template.id, candidate_id: person.id, submission_id: theirs.id },
  });
  assert.deepEqual([draft.subject, draft.text, draft.missing], ["For Sai", "Dear Sai, hello", []]);
});

test("interview emails are listed, and a candidate can stop what people write in the app", async () => {
  const json = { submission_id, interview_type: "phone", scheduled_at: "2035-03-01T09:30:00.000Z" };
  await get(recruiter, "/interviews", { json });
  for (let attempt = 0; attempt < 100 && (await list("?source=interview")).sent_emails.length === 0; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const [{ subject, job_title }] = (await list("?source=interview")).sent_emails;
  assert.deepEqual([subject, job_title], ["Your interview for Analyst", "Analyst"]);

  const send = () => call(recruiter, "/emails", { json: { ...about, subject: "Hi", text: "Hi" } });
  await runSql("UPDATE candidates SET stopped_emails_at = ? WHERE id = ?", [
    new Date().toISOString(),
    about.candidate_id,
  ]);
  assert.equal((await send()).status, 409);
  await runSql("UPDATE candidates SET stopped_emails_at = NULL WHERE id = ?", [about.candidate_id]);
  assert.deepEqual([(await send()).status, (await send()).status, (await send()).status], [201, 201, 429]);
});

test("one inbox can have several accounts, and the code goes to the address as it was written", async () => {
  mails.length = 0;
  const profile = { password: PASSWORD, first_name: "Sam", last_name: "Lee", company_name: "Supply Co" };
  const people = [
    ["candidate", "Sam.Lee+one@gmail.com"],
    ["vendor", "sam.lee+two@gmail.com"],
    ["candidate", "sam.lee@gmail.com"],
  ];
  for (const [index, [role, email]] of people.entries()) {
    const { signupToken } = await get(null, "/auth/signup", { json: { email, role, ...profile } });
    assert.match(mails[index], new RegExp(`^To: ${email.toLowerCase().replaceAll(/[.+]/g, "\\$&")}\r?$`, "m"));
    await get(null, "/auth/verify-otp", { json: { email, otp: TEST_OTP, signupToken } });
  }
  for (const [role, email] of people) {
    // Capitals make no difference, all the rest does.
    const { user } = await get(null, "/auth/login", { json: { email: email.toUpperCase(), password: PASSWORD } });
    assert.deepEqual([user.role, user.email], [role, email.toLowerCase()]);
    assert.equal((await call(null, "/auth/signup", { json: { email, role, ...profile } })).status, 409);
  }
  assert.equal(
    (await call(null, "/auth/login", { json: { email: "samlee@gmail.com", password: PASSWORD } })).status,
    401,
  );
});
