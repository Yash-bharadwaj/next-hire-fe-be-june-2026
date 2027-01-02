import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { extractText } from "unpdf";
import { startAiStandIn } from "./aiStandIn.mjs";
import { startMailServer, startServer } from "./helpers.mjs";

const readPdf = async (content) => {
  const { text, totalPages } = await extractText(new Uint8Array(content), { mergePages: false });
  return { text: text.join("\n"), pages: totalPages };
};

/** Keeps what it gets. Answers with a number, or with an error at /down until `isUp`. */
const received = [];
let isUp = false;
const receiver = createServer((request, reply) => {
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    received.push({ path: request.url, headers: request.headers, body: JSON.parse(body) });
    reply.statusCode = request.url === "/down" && !isUp ? 400 : 200;
    // Longer than what is kept to show, to see that the details still arrive.
    reply.end(JSON.stringify({ padding: "x".repeat(6000), data: { employees: [{ id: 4711 }] } }));
  });
});
await new Promise((resolve) => receiver.listen(0, "127.0.0.1", resolve));
after(() => receiver.close());
const at = (path) => `http://127.0.0.1:${receiver.address().port}${path}`;

const ai = await startAiStandIn();
const { mails, settings } = await startMailServer();
const { origin, call, get, newAccount, runSql, runsOf, recruiter, candidate } = await startServer({
  ...settings,
  ...ai.settings,
  GEMINI_API_KEY: "AIza-key-of-the-host-0000",
  AUTOMATION_ALLOW_PRIVATE_ADDRESSES: "true",
  AUTOMATION_RETRY_MS: "50,50",
  FRONTEND_URL: "https://app.example.com",
});
const colleague = await newAccount("recruiter");

/** A time zone in which it is this hour now, so that a test doesn't depend on the clock. */
const zoneAt = (hour) => {
  const ahead = ((hour - new Date().getUTCHours() + 36) % 24) - 12;
  return ahead === 0 ? "Etc/GMT" : `Etc/GMT${ahead > 0 ? "-" : "+"}${Math.abs(ahead)}`;
};
const NOON = zoneAt(12);

const until = async (what, check) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`waited too long: ${what}`);
};

const template = async (kind, module, title, content, token = recruiter) =>
  (await get(token, "/automation-templates", { json: { name: `${kind} ${title}`, kind, module, title, content } }))
    .template;
const automate = async (event_type, actions, more = {}) => {
  const { automation } = await get(recruiter, "/automations", {
    json: { name: `On ${event_type}`, event_type, is_active: true, time_zone: NOON, actions, ...more },
  });
  return {
    ...automation,
    run: (status) =>
      until(`${event_type} ${status}`, async () => {
        const run = (await runsOf(recruiter, automation.id)).find((one) => one.status === status && !one.is_test);
        return run && (await get(recruiter, `/automation-runs/${run.id}`)).run;
      }),
    off: () => get(recruiter, `/automations/${automation.id}`, { method: "PUT", json: { is_active: false } }),
  };
};
const newJob = (more = {}) =>
  get(recruiter, "/recruiter/jobs", {
    json: {
      title: "Data analyst",
      description: "Text",
      company_name: "Acme",
      location: "Pune",
      job_type: "full_time",
      status: "active",
      ...more,
    },
  });
const apply = async (job) => (await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} })).submission_id;
const decide = (run, approve, step = 0) =>
  call(recruiter, `/automation-outputs/${run.steps[step].id}/decision`, { json: { approve } });
const text = (value) => ({ type: "text", text: value });
const plain = (mail) => mail.replace(/=\r\n/g, "").replace(/=3D/g, "=");
/** The finished file, as someone downloads it. */
const download = async (path) => {
  const reply = await fetch(`${origin}/api/v1${path}`, { headers: { authorization: `Bearer ${recruiter}` } });
  assert.equal(reply.status, 200, path);
  const content = Buffer.from(await reply.arrayBuffer());
  return { type: reply.headers.get("content-type"), name: reply.headers.get("content-disposition"), content };
};

/** Longer than a line of a letter, with nowhere to break. */
const LONG_ADDRESS = `https://example.com/${"a".repeat(150)}`;
const letter = await template("document", "submission", "Offer for {{job.title}}", {
  header: "{{job.company_name}}\nMain street 1",
  footer: "Made by us, प्रिया शर्मा",
  paper: { size: "Letter", direction: "portrait" },
  blocks: [
    text("Dear {{candidate.first_name}}, pay in ₹ for <b>Zoë</b>."),
    text(LONG_ADDRESS),
    { type: "details", rows: [{ label: "Place", text: "{{job.location}}" }] },
    { type: "list", list: "job.required_skills" },
    { type: "list", list: "submission.interviews" },
    { type: "code", text: "https://example.com/{{submission.submission_id}}", label: "Scan me" },
    { type: "line" },
  ],
});

test("a document is filled in, and comes as a page and as a PDF on the paper asked for", async () => {
  const automation = await automate("submission.created", [{ kind: "document", template_id: letter.id }]);
  const job = await newJob({ title: "Paper job", required_skills: ["SQL", "R & D"] });
  await apply(job);
  const run = await automation.run("done");
  const [step] = run.steps;
  assert.equal(step.template, letter.name);
  assert.equal(step.request.title, "Offer for Paper job");
  const places = Object.fromEntries(step.request.places.map(({ name, value }) => [name, value]));
  assert.equal(places["Job: Title"], "Paper job");
  assert.equal(places["Job: Primary Skills"], "2 entries");
  assert.equal(places["Submission Interviews"], null);

  const path = `/automation-outputs/${step.id}/document`;
  const page = await download(path);
  assert.match(page.type, /text\/html/);
  assert.match(page.name, /attachment; filename="Offer for Paper job\.html"/);
  const html = page.content.toString("utf8");
  assert.match(html, /size:Letter portrait/);
  assert.match(html, /&lt;b&gt;Zoë&lt;\/b&gt;/);
  assert.match(html, /<li>R &amp; D<\/li>/);
  assert.match(html, new RegExp(`href="${LONG_ADDRESS}"`));
  const longest = Math.max(
    ...html
      .replace(/<[^>]*>/g, " ")
      .match(/a+/g)
      .map((word) => word.length),
  );
  assert(longest <= 24, "a long address can break, so that it stays on the paper");
  assert.match(html, /<img src="data:image\/png;base64,/);
  assert.doesNotMatch(html, /\{\{|undefined|null/);

  const pdf = await download(`${path}?format=pdf`);
  assert.match(pdf.type, /application\/pdf/);
  const read = await readPdf(pdf.content);
  for (const words of [
    "Acme",
    "Offer for Paper job",
    "pay in ₹ for <b>Zoë</b>",
    "Pune",
    "R & D",
    "Scan me",
    "Made by us",
  ]) {
    assert(read.text.includes(words), `"${words}" is missing in: ${read.text}`);
  }
  assert.match(pdf.content.toString("latin1"), /MediaBox \[0 0 612 792\]/);
  const wide = await download(`${path}?format=pdf&size=A4&direction=landscape`);
  assert.match(wide.content.toString("latin1"), /MediaBox \[0 0 841\.89 595\.28\]/);

  assert.equal((await call(colleague.token, path)).status, 403);
  await automation.off();
});

test("a long document goes over several pages, with nothing lost", async () => {
  const lines = Array.from({ length: 60 }, (_, index) =>
    text(`Line ${index + 1} ${"words ".repeat(20)}end${index + 1}.`),
  );
  const rows = Array.from({ length: 50 }, (_, index) => ({ label: `Row ${index + 1}`, text: `Value ${index + 1}` }));
  const reply = await fetch(`${origin}/api/v1/automation-templates/preview?format=pdf`, {
    method: "POST",
    headers: { authorization: `Bearer ${recruiter}`, "content-type": "application/json" },
    body: JSON.stringify({
      kind: "document",
      module: "job",
      title: "Long",
      content: { blocks: [...lines.slice(0, 55), { type: "details", rows }] },
    }),
  });
  assert.equal(reply.status, 200);
  const { text: read, pages } = await readPdf(await reply.arrayBuffer());
  assert(pages >= 4 && pages <= 9, `${pages} pages`);
  for (const words of ["end1.", "end55.", "Row 1", "Value 50", `${pages} / ${pages}`])
    assert(read.includes(words), words);
});

test("an email from a template has a layout, a PDF, a QR code and a link to stop", async () => {
  const mailTemplate = await template("email", "submission", "About {{job.title}}", {
    blocks: [text("Hello {{candidate.first_name}}"), { type: "code", text: "https://example.com/x" }],
  });
  const automation = await automate("submission.created", [
    { kind: "email", to: "candidate", template_id: mailTemplate.id, attachment_id: letter.id, approve: true },
  ]);
  await apply(await newJob({ title: "Mail job", required_skills: ["SQL"] }));

  // It waits, and the owner hears about it. Nothing went out.
  mails.length = 0;
  const waiting = await automation.run("to_approve");
  assert.equal(waiting.steps[0].problem.code, "to_approve");
  assert.equal(waiting.steps[0].request.title, "About Mail job");
  const { activities } = await get(recruiter, "/dashboard/activity?limit=50");
  assert(activities.some(({ record_id, module }) => record_id === waiting.id && module === "run"));
  assert.equal(mails.length, 0);

  // What was read is what is sent, also when the template changes in between.
  await get(recruiter, `/automation-templates/${mailTemplate.id}`, {
    method: "PUT",
    json: { ...mailTemplate, title: "Something else" },
  });
  assert.equal((await decide(waiting, true)).status, 200);
  assert.equal((await decide(waiting, true)).status, 409);
  await automation.run("done");
  const mail = plain(mails[0]);
  assert.match(mail, /^Subject: About Mail job/im);
  assert.match(mail, /filename="?Offer for Mail job\.pdf/);
  assert.match(mail, /src="cid:picture-1"/);
  assert.match(mail, /List-Unsubscribe:\s+<https:\/\/app\.example\.com\/stop-emails\//);

  // The link works without signing in, and only as it was sent.
  const [, link] = /stop-emails\/([\w.-]+)/.exec(mail);
  assert.equal((await call(null, `/email-choice/${link}x`)).status, 404);
  assert.deepEqual(await get(null, `/email-choice/${link}`), { gets_emails: true });
  await get(null, `/email-choice/${link}`, { method: "PUT", json: { gets_emails: false } });
  await apply(await newJob({ title: "Stopped", required_skills: ["SQL"] }));
  const skipped = await automation.run("skipped");
  assert.equal(skipped.steps[0].problem.code, "opted_out");
  await get(null, `/email-choice/${link}`, { method: "PUT", json: { gets_emails: true } });

  await apply(await newJob({ title: "No", required_skills: ["SQL"] }));
  assert.equal((await decide(await automation.run("to_approve"), false)).status, 200);
  assert.equal(mails.length, 1);

  // The words can be changed with the yes. Only the texts change, the rest stays.
  await apply(await newJob({ title: "Edited", required_skills: ["SQL"] }));
  const { steps } = await automation.run("to_approve");
  const sendEdited = (json) =>
    call(recruiter, `/automation-outputs/${steps[0].id}/decision`, { json: { approve: true, ...json } });
  assert.equal((await sendEdited({ title: " ", texts: {} })).status, 400);
  assert.equal((await sendEdited({ title: "Good news", texts: { 0: "" } })).status, 400);
  assert.equal((await sendEdited({ title: "Good news", texts: { 0: "Dear Carl", 1: "no code" } })).status, 200);
  const edited = plain(await until("the edited email", () => mails[1]));
  assert.match(edited, /^Subject: Good news/im);
  assert.match(edited, /Dear Carl/);
  assert.doesNotMatch(edited, /Hello Carl|no code/);
  const inUse = await call(recruiter, `/automation-templates/${letter.id}`, { method: "DELETE" });
  assert.equal(inUse.status, 409);
  await automation.off();
});

test("an email to a candidate waits when a detail is missing, and at night", async () => {
  const email = { kind: "email", to: "candidate", title: "Hi", text: "Until {{job.application_deadline}}" };
  const missing = await automate("submission.created", [email]);
  await apply(await newJob({ title: "No deadline" }));
  const held = await missing.run("to_approve");
  assert.equal(held.steps[0].problem.code, "details_missing");
  assert.deepEqual(held.steps[0].request.places, [{ name: "Job: Application Deadline", value: null }]);
  await missing.off();

  mails.length = 0;
  const night = await automate("submission.created", [{ ...email, text: "Hi" }], { time_zone: zoneAt(23) });
  const urgent = await automate("submission.created", [{ ...email, title: "Urgent", text: "Hi", at_night: true }], {
    time_zone: zoneAt(23),
  });
  await apply(await newJob({ title: "Night job" }));
  await urgent.run("done");
  const run = await until("night", async () => {
    const { steps } = await night.run("waiting");
    return steps[0].problem?.code === "night" && steps[0];
  });
  const hours = (new Date(run.next_attempt_at) - Date.now()) / 3_600_000;
  assert(hours > 8 && hours <= 9, `${hours} hours`);
  assert.equal(mails.length, 1);
  await night.off();
  await urgent.off();
});

const connect = async (path) =>
  (await get(recruiter, "/automation-connections", { json: { name: path, url: at(path) } })).connection.id;

test("a webhook uses the receiver's names, and what follows uses its answer", async () => {
  const mapping = await template("mapping", "submission", "", {
    fields: [
      { name: "employee.name", text: "{{candidate.first_name}} {{candidate.last_name}}" },
      { name: "employee.experience", text: "{{candidate.experience_years}}" },
      { name: "skills", text: "{{job.required_skills}}" },
      { name: "until", text: "{{job.application_deadline}}" },
      { name: "source", text: "next-hire" },
    ],
  });
  const actions = (path) => [
    {
      kind: "webhook",
      connection_id: path,
      mapping_id: mapping.id,
      awaits_answer: true,
      keep: [{ key: "number", label: "Employee number", path: "data.employees.0.id" }],
    },
    { kind: "task", to: "me", title: "Employee {{answer.number}} is in payroll", priority: "low" },
  ];
  const automation = await automate("submission.created", actions(await connect("/ok")));
  await get(candidate, "/candidate/profile", { method: "PUT", json: { experience_years: 4 } });
  await apply(await newJob({ title: "Payroll job", required_skills: ["SQL", "R"] }));
  const run = await automation.run("done");
  const { body } = received.find(({ path }) => path === "/ok");
  assert.match(body.employee.name, /^\w+ \w+/);
  assert.deepEqual(
    [body.employee.experience, body.skills, body.until, body.source],
    [4, ["SQL", "R"], null, "next-hire"],
  );
  assert.equal(run.steps[0].request.places.find(({ name }) => name === "until").value, null);
  assert.equal(run.steps[1].request.title, "Employee 4711 is in payroll");
  assert.deepEqual(run.steps[1].request.places, [{ name: "Answer: Employee number", value: "4711" }]);
  const { run: trial } = await get(recruiter, `/automations/${automation.id}/test`, { method: "POST" });
  assert.equal(trial.steps[1].request.title, "Employee 4711 is in payroll");
  assert.equal(received.at(-1).headers["webhook-test"], "true");
  await automation.off();

  // Without an answer the task waits. A retry that works lets it go on, a test gives up.
  const broken = await automate("submission.created", actions(await connect("/down")));
  await apply(await newJob({ title: "Down job", application_deadline: "2099-03-04" }));
  const failed = await broken.run("failed");
  assert.deepEqual([failed.steps[0].status, failed.steps[1].status], ["failed", "waiting"]);
  assert.equal(received.find(({ path }) => path === "/down").body.until, "2099-03-04");
  const { run: failedTrial } = await get(recruiter, `/automations/${broken.id}/test`, { method: "POST" });
  assert.deepEqual([failedTrial.status, failedTrial.steps[1].problem.code], ["failed", "not_reached"]);
  isUp = true;
  await get(recruiter, `/automation-runs/${failed.id}/retry`, { method: "POST" });
  const mended = await broken.run("done");
  assert.equal(mended.steps[1].request.title, "Employee 4711 is in payroll");
  await broken.off();
});

test("previews show the newest record, and every example works", async () => {
  await runSql("UPDATE jobs SET application_deadline = NULL WHERE title = ?", ["Down job"]);
  const { starters } = await get(recruiter, "/automation-templates");
  const { choices } = await get(recruiter, "/automations/catalogue");
  assert.deepEqual(
    [...new Set(starters.map(({ kind }) => kind))].sort(),
    choices.templates.map(({ key }) => key).sort(),
  );
  await get(recruiter, "/business-partners", { json: { name: "Preview Client", is_client: true } });
  const submission = await apply(await newJob({ title: "Preview job" }));
  await get(recruiter, `/recruiter/submissions/${submission}/interviews`, {
    json: { scheduled_at: new Date(Date.now() + 9e7).toISOString(), interview_type: "phone", duration_minutes: 30 },
  });
  await get(recruiter, "/tickets", {
    json: { title: "Can't sign in", description: "Since this morning", category: "Other" },
  });
  for (const { name, purpose: _purpose, ...starter } of starters) {
    const reply = await call(recruiter, "/automation-templates/preview", { json: { ...starter, time_zone: NOON } });
    assert.equal(reply.status, 200, `${name}: ${reply.text}`);
    if (starter.kind === "import") assert.equal(JSON.parse(reply.text).data.is_complete, true, reply.text);
    const created = await call(recruiter, "/automation-templates", { json: { ...starter, name } });
    assert.equal(created.status, 201, name);
  }
  // The search at the top of the app finds them.
  const [{ name }] = starters;
  const found = await get(recruiter, `/automation-templates?search=${encodeURIComponent(name.toUpperCase())}`);
  assert.ok(found.templates.some((template) => template.name === name));
  assert.deepEqual((await get(recruiter, "/automation-templates?search=nothing-like-it")).templates, []);
});

test("a test of an email goes to the person who wrote it", async () => {
  mails.length = 0;
  const blocks = [
    { type: "text", text: "Hi" },
    { type: "code", text: "https://example.com" },
  ];
  const { id } = await template("email", "job", "About {{job.title}}", { blocks });
  await get(recruiter, `/automation-templates/${id}/test`, { json: { time_zone: NOON } });
  assert.equal(mails.length, 1);
  assert.match(plain(mails[0]), /Subject: About \w/);
  // Mail programs don't show pictures inside the page.
  assert.match(plain(mails[0]), /src="cid:picture-1"/);
});

test("a template that can't work is refused with a reason", async () => {
  const blocks = [text("Hi")];
  const refused = [
    [{ kind: "email", module: "job", title: "", content: { blocks } }, /subject is empty/],
    [{ kind: "email", module: "job", title: "Hi", content: { blocks: [] } }, /1 to 60 parts/],
    [{ kind: "email", module: "job", title: "Hi {{candidate.first_name}}", content: { blocks } }, /no detail/],
    [
      {
        kind: "document",
        module: "interview",
        title: "Hi",
        content: { blocks: [{ type: "list", list: "job.submissions" }] },
      },
      /which list/,
    ],
    [{ kind: "email", module: "job", title: "Hi", content: { blocks: [{ type: "script" }] } }, /what to add/],
    [{ kind: "letter", module: "job", title: "Hi", content: { blocks } }, /what kind/],
    [{ kind: "mapping", module: "job", content: { fields: [{ name: "a b", text: "x" }] } }, /can't be a field name/],
    [
      { kind: "mapping", module: "job", content: { fields: [{ name: "__proto__.x", text: "x" }] } },
      /can't be a field name/,
    ],
    [
      {
        kind: "mapping",
        module: "job",
        content: {
          fields: [
            { name: "a", text: "x" },
            { name: "a.b", text: "x" },
          ],
        },
      },
      /can't both/,
    ],
  ];
  for (const [json, reason] of refused) {
    const reply = await call(recruiter, "/automation-templates", { json: { name: "A", ...json } });
    assert.equal(reply.status, 400, JSON.stringify(json));
    assert.match(reply.text, reason);
  }
  const wrongEvent = await call(recruiter, "/automations", {
    json: { name: "A", event_type: "job.created", actions: [{ kind: "document", template_id: letter.id }] },
  });
  assert.match(wrongEvent.text, /details that don't come with this trigger/);
  const theirs = await template("document", "job", "Theirs", { blocks }, colleague.token);
  const notMine = await call(recruiter, "/automations", {
    json: { name: "A", event_type: "job.created", actions: [{ kind: "document", template_id: theirs.id }] },
  });
  assert.match(notMine.text, /Choose a template/);
});

const OFFER = `<!DOCTYPE html><html><head><style>.band{background:#123456;color:#fff} p{margin:4px}</style>
  <script>alert(1)</script></head><body onload="alert(2)">
  <div class="band"><h1>Offer for {{candidate.first_name}}</h1></div>
  <p>Place: {{job.location}} <a href="javascript:alert(3)">here</a> <img src="https://tracker.example.com/p.png"></p>
  <table><tr><th>Part</th><th>Amount</th></tr><tr><td>Basic</td><td>₹ 40,000</td></tr></table>
  <div style="page-break-before: always"><p>Second sheet, नमस्ते</p></div></body></html>`;
const readPage = (content) =>
  call(recruiter, "/automation-templates/read-page", { json: { data: Buffer.from(content).toString("base64") } });

test("a design of one's own stays as it is, without anything that runs or calls home", async () => {
  const { status, body } = await readPage(OFFER);
  assert.equal(status, 200);
  const { page } = body.data;
  assert.match(page, /#123456|rgb\(18, 52, 86\)/, "the looks go along with the parts");
  assert.match(page, /\{\{candidate\.first_name\}\}/);
  assert.doesNotMatch(page, /script|onload|alert|tracker/i);

  const design = await template("document", "submission", "Own offer", { page });
  const automation = await automate("submission.created", [{ kind: "document", template_id: design.id }]);
  await apply(await newJob({ title: "Own page job", location: "<i>Pune</i>" }));
  const [step] = (await automation.run("done")).steps;
  const path = `/automation-outputs/${step.id}/document`;
  const html = (await download(path)).content.toString("utf8");
  assert.match(html, /Offer for \w+/);
  assert.match(html, /&lt;i&gt;Pune&lt;\/i&gt;/, "a detail can't bring parts of its own");
  assert.doesNotMatch(html, /\{\{/);
  const pdf = await readPdf((await download(`${path}?format=pdf`)).content);
  for (const words of ["Offer for", "Basic", "40,000", "Second sheet"])
    assert.ok(pdf.text.replace(/\s+/g, " ").includes(words), `"${words}" is missing in: ${pdf.text}`);
  await automation.off();

  // Saved by hand, past the button, it is cleaned all the same.
  const sly = await template("document", "job", "Sly", { page: "<p onclick='x()'>Hi</p><script>x()</script>" });
  assert.doesNotMatch(JSON.stringify(sly.content), /onclick|script/);
  const unknown = {
    name: "A",
    kind: "document",
    module: "job",
    title: "A",
    content: { page: "<p>{{job.salary_of_boss}}</p>" },
  };
  assert.match(await call(recruiter, "/automation-templates", { json: unknown }).then(({ text }) => text), /no detail/);
  assert.equal((await readPage("")).status, 400);
  assert.equal((await readPage("PK\u0003\u0004 no real Word file")).status, 422);
});

test("a table has as many columns as one likes, in the page, the PDF and the email", async () => {
  const table = {
    type: "table",
    columns: ["Part", "Monthly", "Yearly"],
    rows: [
      ["Basic", "{{job.location}}", ""],
      ["HRA", "1", "12"],
    ],
  };
  const pay = await template("document", "job", "Pay", { blocks: [table] });
  assert.deepEqual(pay.content.blocks, [table]);
  for (const [format, type] of [
    ["html", "text/html"],
    ["pdf", "application/pdf"],
  ]) {
    const reply = await call(recruiter, "/automation-templates/preview", {
      json: { kind: "document", module: "job", title: "Pay", content: pay.content, format },
    });
    assert.equal(reply.status, 200, type);
  }
  const wrong = async (more) =>
    (
      await call(recruiter, "/automation-templates", {
        json: { name: "A", kind: "document", module: "job", title: "A", content: { blocks: [{ ...table, ...more }] } },
      })
    ).status;
  assert.equal(await wrong({ columns: [] }), 400);
  assert.equal(await wrong({ columns: Array(9).fill("x") }), 400);
  assert.equal(await wrong({ rows: [["{{job.nothing}}", "", ""]] }), 400);
});

test("AI writes a first version, and a detail that isn't there doesn't get through", async () => {
  let asked;
  ai.says = (question) => {
    asked = question;
    return {
      name: "Warm offer",
      title: "Offer for {{job.title}}",
      parts: [
        { type: "text", text: "Dear {{candidate.first_name}}" },
        { type: "table", columns: ["Part", "Amount"], rows: [{ cells: ["Basic", "{{placement.salary}}"] }] },
      ],
    };
  };
  const suggest = (json) => call(recruiter, "/automation-templates/suggest", { json });
  const reply = await suggest({ kind: "document", module: "submission", wish: "A warm offer with a pay table" });
  assert.equal(reply.status, 200, reply.text);
  assert.match(JSON.stringify(asked), /A warm offer with a pay table/);
  const { name, title, blocks } = reply.body.data;
  assert.equal(name, "Warm offer");
  assert.deepEqual(blocks[1], { type: "table", columns: ["Part", "Amount"], rows: [["Basic", "[placement.salary]"]] });
  const saved = await template("document", "submission", title, { blocks });
  assert.ok(saved.id, "what it wrote can be saved as it is");
  assert.equal((await suggest({ kind: "document", module: "submission", wish: "" })).status, 400);
  assert.equal((await suggest({ kind: "mapping", module: "job", wish: "x" })).status, 400);
});
