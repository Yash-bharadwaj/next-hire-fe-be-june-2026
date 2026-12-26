import assert from "node:assert/strict";
import { test } from "node:test";
import { startServer } from "./helpers.mjs";

const { origin, call, get, newAccount, runSql, recruiter: owner, candidate, vendor } = await startServer();
const { token: colleague, user: colleagueUser } = await newAccount("recruiter");
const { token: other } = await newAccount("recruiter");
const { user: outsider } = await newAccount("candidate");

const put = (json) => ({ method: "PUT", json });
const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

/** One job with everything that hangs from it. The colleague is its account manager. */
const job = await get(owner, "/recruiter/jobs", {
  json: {
    title: "Record owner",
    description: "Text",
    company_name: "Acme",
    location: "Remote",
    job_type: "full_time",
    status: "draft",
    account_manager_id: colleagueUser.id,
  },
});
const person = await get(owner, "/candidate-search", {
  json: { email: "hired@example.com", first_name: "Hired", last_name: "Person" },
});
const sourced = await get(owner, `/recruiter/jobs/${job.id}/source-candidates`, {
  json: { candidate_ids: [person.candidate.id] },
});
const [submission] = sourced.added;
const { interview } = await get(owner, "/interviews", {
  json: { submission_id: submission.id, scheduled_at: tomorrow },
});
await get(owner, `/recruiter/submissions/${submission.id}/status`, put({ status: "offered" }));
const { placements } = await get(owner, "/placements?limit=100");
const placement = placements.find(({ submission_id }) => submission_id === submission.id);
const { businessPartner: client } = await get(owner, "/business-partners", { json: { name: "Acme" } });
const task = await get(owner, "/recruiter/tasks", { json: { title: "Call", job_id: job.id } });

test("a record opens for those it belongs to, and for nobody else", async () => {
  const everyone = { owner, colleague, other, candidate, vendor };
  for (const [path, allowed, options] of [
    [`/jobs/${job.id}`, ["owner", "colleague"]],
    [`/recruiter/jobs/${job.id}`, ["owner", "colleague"]],
    [`/recruiter/jobs/${job.id}/submissions`, ["owner", "colleague"]],
    [`/recruiter/jobs/${job.id}/profitability`, ["owner", "colleague"]],
    [`/recruiter/jobs/${job.id}/team-members`, ["owner", "colleague"]],
    [`/submissions?job_id=${job.id}`, ["owner", "colleague"]],
    [`/submissions/job/${job.id}`, ["owner", "colleague"]],
    [`/submissions/${submission.id}`, ["owner", "colleague"]],
    [`/recruiter/submissions/${submission.id}`, ["owner", "colleague"]],
    [`/interviews/${interview.id}`, ["owner", "colleague"]],
    [`/placements/${placement.id}`, ["owner"]],
    [`/business-partners/${client.id}`, ["owner"]],
    [`/business-partners/${client.id}/activity`, ["owner"]],
    [`/recruiter/tasks?job_id=${job.id}`, ["owner", "colleague"]],
    [`/recruiter/jobs/${job.id}`, ["owner", "colleague"], put({ location: "Pune" })],
    [`/interviews/${interview.id}`, ["owner", "colleague"], put({ location: "Room 1" })],
    [`/placements/${placement.id}`, ["owner"], put({ location: "Pune" })],
    [`/business-partners/${client.id}`, ["owner"], put({ city: "Pune" })],
    [`/recruiter/tasks/${task.id}`, ["owner", "colleague"], put({ title: "Call back" })],
  ]) {
    for (const [name, token] of Object.entries(everyone)) {
      const { status } = await call(token, path, options);
      // A draft job isn't there at all for candidates and vendors.
      const opened = status === 200;
      assert.equal(opened, allowed.includes(name), `${name} ${options?.method ?? "GET"} ${path}: ${status}`);
      if (!opened) assert([403, 404].includes(status), `${name} ${path}: ${status}`);
    }
  }
  const unknown = "00000000-0000-4000-8000-000000000000";
  for (const path of [`/recruiter/jobs/${unknown}`, `/interviews/${unknown}`, `/placements/${unknown}`]) {
    assert.equal((await call(owner, path)).status, 404, path);
  }
});

test("only the job's creator or assignee can delete it, only a client's creator the client", async () => {
  assert.equal((await call(colleague, `/recruiter/jobs/${job.id}`, { method: "DELETE" })).status, 404);
  assert.equal((await call(colleague, `/jobs/${job.id}`, { method: "DELETE" })).status, 403);
  await get(owner, `/business-partners/${client.id}`, put({ assigned_to: colleagueUser.id }));
  await get(colleague, `/business-partners/${client.id}`);
  assert.equal((await call(colleague, `/business-partners/${client.id}`, { method: "DELETE" })).status, 403);
});

test("a note stays the words of whoever wrote it, and a private one is only theirs", async () => {
  for (const base of [
    `/recruiter/jobs/${job.id}`,
    `/recruiter/submissions/${submission.id}`,
    `/interviews/${interview.id}`,
  ]) {
    const add = async (content, isPrivate) =>
      (await get(owner, `${base}/notes`, { json: { title: "t", content, isPrivate } })).notes_history.at(-1);
    const shared = await add("For the whole team", false);
    const secret = await add("Only for my eyes", true);

    assert.match((await call(owner, base)).text, /Only for my eyes/, base);
    const theirs = await call(colleague, base);
    assert.match(theirs.text, /For the whole team/, base);
    assert.doesNotMatch(theirs.text, /Only for my eyes/, base);
    const added = await call(colleague, `${base}/notes`, { json: { title: "t", content: "Mine" } });
    assert.doesNotMatch(added.text, /Only for my eyes/, base);

    for (const [note, status] of [
      [shared, 403],
      [secret, 404],
    ]) {
      const path = `${base}/notes/${note.id}`;
      assert.equal((await call(colleague, path, put({ content: "Forged" }))).status, status, path);
      assert.equal((await call(colleague, path, { method: "DELETE" })).status, status, path);
    }
    await get(owner, `${base}/notes/${shared.id}`, put({ content: "Changed" }));
    await get(owner, `${base}/notes/${secret.id}`, { method: "DELETE" });
  }
});

test("an edit can't slip in notes, files or an owner", async () => {
  const forged = {
    notes_history: [{ id: "x", content: "Forged", by: "someone" }],
    attachments: [{ id: "x", url: "documents/forged.pdf", name: "Forged" }],
    created_by: outsider.id,
    recruiter_id: outsider.id,
  };
  for (const path of [`/recruiter/jobs/${job.id}`, `/placements/${placement.id}`, `/business-partners/${client.id}`]) {
    await get(owner, path, put({ ...forged, city: "Goa", location: "Goa" }));
    const saved = (await call(owner, path)).text;
    assert.match(saved, /Goa/, path);
    assert.doesNotMatch(saved, /Forged/, path);
    assert(!saved.includes(outsider.id), path);
  }
});

test("only a recruiter can be put on a record", async () => {
  for (const [path, options] of [
    [`/recruiter/jobs/${job.id}`, put({ account_manager_id: outsider.id })],
    [`/recruiter/jobs/${job.id}`, put({ assigned_to: outsider.id })],
    [`/recruiter/jobs/${job.id}/team-members`, { json: { user_id: outsider.id, role: "recruiter" } }],
    [`/interviews/${interview.id}`, put({ interviewer_id: outsider.id })],
    [`/business-partners/${client.id}`, put({ assigned_to: outsider.id })],
    [`/recruiter/tasks`, { json: { title: "Call", assigned_to: outsider.id } }],
    [`/recruiter/tasks/${task.id}`, put({ assigned_to: outsider.id })],
  ]) {
    const reply = await call(owner, path, options);
    assert.equal(reply.status, 400, `${path}: ${reply.text}`);
    assert.match(reply.text, /Only a recruiter/, path);
  }
});

test("nobody who left gets new work, and what they did before can still be edited", async () => {
  const { token, user } = await newAccount("recruiter");
  const theirs = await get(owner, "/recruiter/tasks", { json: { title: "Theirs", assigned_to: user.id } });
  await runSql("UPDATE users SET status = 'suspended' WHERE id = ?", [user.id]);
  assert.equal((await call(token, "/recruiter/jobs")).status, 401);
  for (const [path, options] of [
    [`/recruiter/jobs/${job.id}`, put({ account_manager_id: user.id })],
    [`/recruiter/jobs/${job.id}/team-members`, { json: { user_id: user.id, role: "recruiter" } }],
    [`/interviews/${interview.id}`, put({ interviewer_id: user.id })],
    [`/business-partners/${client.id}`, put({ assigned_to: user.id })],
    [`/recruiter/tasks/${task.id}`, put({ assigned_to: user.id })],
  ]) {
    const reply = await call(owner, path, options);
    assert.equal(reply.status, 400, `${path}: ${reply.text}`);
    assert.match(reply.text, /active in the team/, path);
  }
  await get(owner, `/recruiter/tasks/${theirs.id}`, put({ title: "Still theirs", assigned_to: user.id }));
});

test("a file opens for whoever may open its record", async () => {
  const form = new FormData();
  form.append("file", new Blob(["Plan"], { type: "application/pdf" }), "plan.pdf");
  const { attachments } = await get(owner, `/interviews/${interview.id}/attachments`, { form });
  const path = `/files/resolve?key=${encodeURIComponent(attachments.at(-1).url)}`;
  const { url } = await get(colleague, path);
  assert.equal((await fetch(origin + url)).status, 200);
  for (const stranger of [other, candidate, vendor]) assert((await call(stranger, path)).status >= 400);
});

/** A small PDF with two lines. Without `index` the list of its parts is missing, as some programs leave it. */
const pdfWith = (lines, { index = true } = {}) => {
  const text = `BT /F1 18 Tf 72 720 Td ${lines.map((line) => `(${line}) Tj 0 -24 Td`).join(" ")} ET`;
  const parts = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>",
    `<</Length ${text.length}>>\nstream\n${text}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  const places = [];
  let file = "%PDF-1.4\n";
  parts.forEach((part, at) => {
    places.push(`${String(file.length).padStart(10, "0")} 00000 n \n`);
    file += `${at + 1} 0 obj\n${part}\nendobj\n`;
  });
  const start = file.length;
  if (index) file += `xref\n0 6\n0000000000 65535 f \n${places.join("")}`;
  return `${file}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
};

test("documents are read, and a damaged one says what to do", async () => {
  const textOf = async (content, name = "plan.pdf") => {
    const form = new FormData();
    form.append("file", new Blob([content], { type: "application/pdf" }), name);
    const { attachments } = await get(owner, `/interviews/${interview.id}/attachments`, { form });
    return call(owner, `/files/preview-text?key=${encodeURIComponent(attachments.at(-1).url)}`);
  };
  const lines = ["Priya Nair", "Data Analyst"];
  for (const file of [pdfWith(lines), pdfWith(lines, { index: false })]) {
    const reply = await textOf(file);
    assert.equal(reply.status, 200, reply.text);
    assert.match(reply.text, /Priya Nair\\nData Analyst/);
  }
  const damaged = await textOf(pdfWith(lines).slice(0, 200));
  assert.equal(damaged.status, 422, damaged.text);
  assert.match(damaged.text, /can't be read/);

  const resume = new FormData();
  resume.append("resume", new Blob(["%PDF-1.4 half"], { type: "application/pdf" }), "resume.pdf");
  const refused = await call(owner, "/candidate-search/parse-resume", { form: resume });
  assert.equal(refused.status, 400, refused.text);
  assert.match(refused.text, /can't be read/);
});

test("a replaced profile picture is not kept", async () => {
  const upload = async () => {
    const form = new FormData();
    form.append("avatar", new Blob(["x"], { type: "image/png" }), "me.png");
    return origin + (await get(candidate, "/auth/me/avatar", { form })).profile_image_url;
  };
  const first = await upload();
  assert.equal((await fetch(await upload())).status, 200);
  assert.equal((await fetch(first)).status, 404);
});

test("candidates and vendors open their own applications, not each other's", async () => {
  const { jobs } = await get(vendor, "/vendor/jobs");
  const [open] = jobs;
  const { candidate_id } = await get(vendor, "/vendor/candidates", {
    json: { email: "pool@example.com", first_name: "Pool", last_name: "Person" },
  });
  await get(vendor, `/vendor/jobs/${open.id}/submit`, { json: { candidate_id } });
  const [mine] = (await get(candidate, "/submissions/candidate/my-applications")).submissions;
  const [sent] = (await get(vendor, "/submissions/vendor/my-submissions")).submissions;
  for (const [token, id, status] of [
    [candidate, mine.id, 200],
    [vendor, sent.id, 200],
    [candidate, submission.id, 403],
    [vendor, submission.id, 403],
  ]) {
    assert.equal((await call(token, `/submissions/${id}`)).status, status);
  }
  await get(owner, "/interviews", { json: { submission_id: mine.id, scheduled_at: tomorrow, replace: true } });
  const [own] = (await get(candidate, "/interviews")).interviews;
  await get(candidate, `/interviews/${own.id}`);
});
