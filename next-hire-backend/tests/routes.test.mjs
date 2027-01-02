import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, hkdfSync } from "node:crypto";
import { join } from "node:path";
import { test } from "node:test";
import { startMailServer, startServer } from "./helpers.mjs";

/**
 * Calls every route of the API as every kind of person. A new route has to be
 * added to EXPECTED below, under the people it is for; until then this fails.
 */
const { settings } = await startMailServer();
const { call, get, login, newAccount, newCompany, runSql, recruiter, candidate, vendor } = await startServer({
  ...settings,
  RATE_LIMIT_ANONYMOUS_MAX: "100000",
  AUTH_RATE_LIMIT_MAX: "100000",
  EMAIL_RATE_LIMIT_MAX: "100000",
});

const [colleague, interviewer, stranger, otherCandidate, otherVendor, admin, boss] = await Promise.all(
  ["recruiter", "recruiter", "recruiter", "candidate", "vendor", "recruiter", "recruiter"].map((role) =>
    newAccount(role),
  ),
);
await runSql("UPDATE users SET role = 'admin' WHERE id = ?", [admin.user.id]);

await runSql(
  `UPDATE recruiters SET role_id = (SELECT id FROM team_roles WHERE name = 'Administrator'),
   company_id = (SELECT id FROM companies WHERE is_host) WHERE user_id = ?`,
  [boss.user.id],
);
const rival = await newCompany();

/**
 * Everyone who might knock on the door. The colleague and the interviewer work
 * on the owner's records, the stranger only works at the same company. The boss
 * is its administrator, and it is the one that runs the app. The rival is the
 * administrator of another company, so to them none of these records exist.
 */
const PEOPLE = {
  visitor: null,
  owner: recruiter,
  colleague: colleague.token,
  interviewer: interviewer.token,
  stranger: stranger.token,
  candidate,
  otherCandidate: otherCandidate.token,
  vendor,
  otherVendor: otherVendor.token,
  admin: await login(admin.email),
  boss: boss.token,
  rival: rival.token,
};

const TEAM = "colleague owner";
const COLLEAGUES = `${TEAM} interviewer stranger`;
const RECRUITERS = `${COLLEAGUES} rival`;
/** Each for their own company. */
const ADMINISTRATORS = "boss rival";
/** What stays with one person, also for the boss: their events, emails, calendar and tickets, and changing their notes. */
const PERSONAL = /^\w+ .(automation|emails|calendar-events|tickets).|:noteId$/;
const CANDIDATES = "candidate otherCandidate";
const VENDORS = "otherVendor vendor";
const SIGNED_IN = `${RECRUITERS} ${CANDIDATES} ${VENDORS} admin`;

/** [who may use them, the routes]. Everyone else has to be refused. */
const EXPECTED = [
  [
    `${SIGNED_IN} visitor`,
    `POST /auth/signup
     POST /auth/verify-otp
     POST /auth/resend-otp
     POST /auth/login
     POST /auth/login-otp/request
     POST /auth/login-otp/verify
     POST /auth/refresh-token
     POST /auth/forgot-password
     POST /auth/reset-password
     POST /auth/invitation
     POST /auth/invitation/accept
     POST /auth/set-up/check
     POST /auth/set-up
     GET /jobs
     GET /jobs/:id/public
     GET /locations/states
     GET /locations/cities
     GET /locations/find
     GET /email-choice/:token
     PUT /email-choice/:token
     POST /incoming/:key
     GET /calendar-feed/:file
     POST /automation-clock`,
  ],
  [
    SIGNED_IN,
    `POST /auth/change-password
     POST /auth/logout
     GET /auth/me
     POST /auth/me/avatar
     GET /files/resolve
     GET /files/preview-text
     GET /calendar-events
     POST /calendar-events
     GET /tickets
     POST /tickets`,
  ],
  [`${TEAM} ${CANDIDATES} ${VENDORS} admin`, "GET /jobs/:id"],
  [`${RECRUITERS} admin`, "GET /tickets/assignees"],
  [
    `${RECRUITERS} ${CANDIDATES} ${VENDORS}`,
    `GET /dashboard/stats
     GET /dashboard/activity
     GET /submissions/stats
     GET /placements
     GET /placements/stats`,
  ],
  [
    `${RECRUITERS} ${CANDIDATES}`,
    `GET /interviews
     GET /interviews/stats`,
  ],
  [
    RECRUITERS,
    `GET /dashboard/report
     GET /emails
     POST /emails
     POST /emails/draft
     POST /emails/draft-with-ai
     GET /business-partners
     GET /business-partners/stats
     POST /business-partners
     GET /candidate-search/search
     GET /candidate-search/stats
     POST /candidate-search/parse-resume
     POST /candidate-search/match-text
     POST /candidate-search
     POST /jobs/ai-search
     POST /jobs/parse
     POST /jobs/parse-text
     GET /recruiter/profile
     PUT /recruiter/profile
     GET /recruiter/goals
     PUT /recruiter/goals
     GET /recruiter/team
     GET /company/placement-types
     GET /recruiter/settings/pay-rate-prompt
     PUT /recruiter/settings/pay-rate-prompt
     POST /recruiter/jobs
     GET /recruiter/jobs
     GET /recruiter/jobs/export
     GET /recruiter/jobs/stats
     GET /recruiter/jobs/with-client-number
     POST /recruiter/tasks
     GET /recruiter/tasks
     GET /submissions
     GET /automations/catalogue
     GET /automations
     GET /automations/shared
     POST /automations
     GET /automation-connections
     POST /automation-connections
     POST /automation-event-types
     GET /automation-events
     GET /automation-outputs
     GET /automation-outputs/stats
     GET /automation-simulator/records
     POST /automation-simulator
     GET /automation-templates
     POST /automation-templates
     POST /automation-templates/preview
     POST /automation-templates/read-file
     POST /automation-templates/read-page
     POST /automation-templates/suggest
     GET /automation-templates/first-message
     POST /automation-templates/first-message
     POST /automation-templates/sample
     PUT /automation-templates/hourly-cost
     POST /calendar-account/sign-in
     POST /calendar-account
     DELETE /calendar-account
     GET /calendar-account/link
     POST /calendar-account/link
     DELETE /calendar-account/link
     GET /integrations
     POST /integrations/:key/test
     GET /automation-templates/logos
     POST /automation-templates/logos`,
  ],
  [
    RECRUITERS,
    `GET /team
     GET /departments
     GET /roles`,
  ],
  [RECRUITERS, "GET /ai"],
  [
    COLLEAGUES,
    `GET /emails/receivers/:candidateId
     GET /business-partners/:id/contacts
     POST /business-partners/:id/contacts
     GET /candidate-search/:id
     PUT /candidate-search/:id
     POST /candidate-search/:id/resumes
     DELETE /candidate-search/:id/resumes/:resumeId
     GET /team/:id`,
  ],
  [
    ADMINISTRATORS,
    `GET /ai/usage
     GET /ai/changes
     PUT /ai/keys/:provider
     DELETE /ai/keys/:provider
     POST /ai/keys/:provider/models
     PUT /ai/prices
     PUT /ai/features/:feature
     PUT /ai/defaults
     POST /ai/features/:feature/try
     PUT /ai/limits`,
  ],
  [
    "boss",
    `POST /auth/demo
     GET /companies
     PUT /companies/:id
     POST /companies/:id/people
     PUT /team/:id
     POST /team/:id/invitation
     DELETE /team/:id/invitation
     POST /team/:id/deactivate
     POST /team/:id/activate
     PUT /departments/:id
     DELETE /departments/:id
     PUT /roles/:id
     DELETE /roles/:id`,
  ],
  [
    ADMINISTRATORS,
    `GET /company
     PUT /company
     PUT /company/placement-types
     POST /team
     PUT /team
     POST /team/import
     POST /departments
     POST /roles`,
  ],
  [
    TEAM,
    `GET /business-partners/:id
     PUT /business-partners/:id
     PUT /business-partners/:id/contacts/:contactId
     DELETE /business-partners/:id/contacts/:contactId
     GET /business-partners/:id/detail-stats
     GET /business-partners/:id/activity
     GET /business-partners/:id/revenue-trend
     GET /business-partners/:id/jobs
     GET /agent-reports/:module/:recordId
     POST /agent-reports/:module/:recordId/:agentId
     POST /business-partners/:id/notes
     POST /business-partners/:id/attachments
     DELETE /business-partners/:id/attachments/:attachmentId
     GET /candidate-search/match/:jobId
     GET /recruiter/jobs/:jobId
     PUT /recruiter/jobs/:jobId
     POST /recruiter/jobs/:jobId/notes
     POST /recruiter/jobs/:jobId/attachments
     DELETE /recruiter/jobs/:jobId/attachments/:attachmentId
     GET /recruiter/jobs/:jobId/profitability
     PUT /recruiter/jobs/:jobId/profitability
     POST /recruiter/jobs/:jobId/estimate-pay-rate
     GET /recruiter/jobs/:jobId/team-members
     POST /recruiter/jobs/:jobId/team-members
     PUT /recruiter/team-members/:teamMemberId
     DELETE /recruiter/team-members/:teamMemberId
     POST /recruiter/jobs/:jobId/source-candidates
     GET /recruiter/jobs/:jobId/submissions
     GET /recruiter/submissions/:submissionId
     PUT /recruiter/submissions/:submissionId
     PUT /recruiter/submissions/:submissionId/status
     POST /recruiter/submissions/:submissionId/notes
     POST /recruiter/submissions/:submissionId/attachments
     POST /recruiter/submissions/:submissionId/ai-score
     GET /recruiter/submissions/:submissionId/related-jobs
     POST /recruiter/submissions/:submissionId/interviews
     PUT /recruiter/tasks/:taskId/status
     PUT /recruiter/tasks/:taskId
     DELETE /recruiter/tasks/:taskId
     GET /submissions/job/:jobId
     GET /submissions/:id/busy-times
     POST /interviews
     DELETE /interviews/:id
     POST /interviews/:id/send-reminder
     POST /interviews/:id/ai-score
     POST /interviews/:id/suggest-questions
     POST /interviews/:id/suggest-summary
     POST /placements`,
  ],
  [
    `${TEAM} interviewer`,
    `POST /interviews/:id/notes
     POST /interviews/:id/attachments`,
  ],
  [
    `${TEAM} interviewer candidate`,
    `GET /interviews/:id
     GET /interviews/:id/calendar`,
  ],
  [`${TEAM} candidate`, "PUT /interviews/:id"],
  [
    `${TEAM} candidate vendor`,
    `GET /submissions/:id
     GET /vendor/submissions/:submissionId`,
  ],
  ["candidate owner vendor", "GET /placements/:id"],
  [
    // Only the creator deletes, only the author changes a note, and a placement is its recruiter's.
    "owner",
    `DELETE /business-partners/:id
     PUT /business-partners/:id/notes/:noteId
     DELETE /business-partners/:id/notes/:noteId
     DELETE /candidate-search/:id
     DELETE /jobs/:id
     PUT /recruiter/jobs/:jobId/notes/:noteId
     DELETE /recruiter/jobs/:jobId/notes/:noteId
     PUT /recruiter/submissions/:submissionId/notes/:noteId
     DELETE /recruiter/submissions/:submissionId/notes/:noteId
     PUT /interviews/:id/notes/:noteId
     DELETE /interviews/:id/notes/:noteId
     PUT /placements/:id
     DELETE /placements/:id
     PATCH /placements/:id/terminate
     PATCH /placements/:id/onboarding
     POST /placements/:id/notes
     PUT /placements/:id/notes/:noteId
     DELETE /placements/:id/notes/:noteId
     POST /placements/:id/attachments
     PUT /calendar-events/:eventId
     DELETE /calendar-events/:eventId
     GET /automations/:id
     PUT /automations/:id
     DELETE /automations/:id
     POST /automations/:id/test
     GET /automations/:id/versions
     POST /automations/:id/copy
     PUT /automation-connections/:id
     DELETE /automation-connections/:id
     POST /automation-connections/:id/signing-secret
     DELETE /automation-event-types/:id
     GET /automation-runs/:id
     POST /automation-runs/:id/retry
     GET /automation-events/:id
     GET /automation-outputs/:id
     GET /automation-outputs/:id/document
     POST /automation-outputs/:id/retry
     POST /automation-outputs/:id/run-now
     POST /automation-outputs/:id/cancel
     POST /automation-outputs/:id/decision
     GET /automation-templates/:id
     PUT /automation-templates/:id
     DELETE /automation-templates/:id
     POST /automation-templates/:id/test
     GET /automation-templates/:id/versions
     POST /automation-templates/:id/import-check
     POST /automation-templates/:id/import
     GET /automation-templates/:id/incoming
     PUT /automation-templates/:id/incoming
     POST /automation-templates/:id/incoming/key
     PUT /automation-templates/:id/fetch
     POST /automation-templates/:id/fetch
     POST /automation-connections/:id/pause
     POST /automation-connections/:id/resume
     POST /automation-connections/:id/suggest
     POST /automation-connections/:id/example
     POST /automation-connections/:id/test`,
  ],
  ["owner", "PUT /emails/:emailId"],
  [
    "admin owner",
    `GET /tickets/:ticketId
     PUT /tickets/:ticketId
     DELETE /tickets/:ticketId`,
  ],
  [
    CANDIDATES,
    `GET /candidate/profile
     PUT /candidate/profile
     POST /candidate/resume
     POST /candidate/resume/upload
     GET /candidate/resumes
     GET /candidate/jobs
     GET /candidate/jobs/:jobId
     PUT /candidate/jobs/:jobId/saved
     DELETE /candidate/jobs/:jobId/saved
     POST /candidate/jobs/:jobId/apply
     GET /candidate/submissions
     GET /candidate/interviews
     GET /candidate/onboarding
     GET /experience
     POST /experience
     GET /skills
     POST /skills
     POST /skills/bulk
     GET /submissions/candidate/my-applications`,
  ],
  [
    "candidate",
    `PATCH /candidate/resumes/:id/primary
     DELETE /candidate/resumes/:id
     PUT /experience/:id
     DELETE /experience/:id
     PUT /skills/:id
     DELETE /skills/:id`,
  ],
  ["candidate vendor", "DELETE /submissions/:id/withdraw"],
  [
    VENDORS,
    `GET /vendor/profile
     PUT /vendor/profile
     GET /vendor/jobs
     GET /vendor/jobs/:jobId
     POST /vendor/jobs/:jobId/submit
     GET /vendor/submissions
     POST /vendor/candidates
     GET /vendor/candidates
     GET /submissions/vendor/my-submissions`,
  ],
  [
    "vendor",
    `PUT /vendor/candidates/:candidateId
     DELETE /vendor/candidates/:candidateId`,
  ],
].flatMap(([people, routes]) =>
  routes
    .trim()
    .split(/\n\s*/)
    .map((route) => {
      const names = people.split(" ");
      const isForBoss = names.includes("boss") || names.includes("stranger") || names.includes("owner");
      const isOnlyTheirs = PERSONAL.test(route) && !names.includes("stranger");
      return [route, isForBoss && !isOnlyTheirs ? [...new Set([...names, "boss"])] : names];
    }),
);

const nobodysId = "00000000-0000-4000-8000-000000000000";
const later = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
const put = (json) => ({ method: "PUT", json });

// Words that only turn up where the wrong person sees something. The owner writes them.
const FOR_THE_TEAM = "KEEP-IN-TEAM";
const FOR_THE_INTERVIEWER = "KEEP-AMONG-US";
const FOR_THE_OWNER = "KEEP-TO-MYSELF";
const ABOUT_THE_CANDIDATE = "ABOUT-ONE-CANDIDATE";

/** A new set of records with everything on it, and the ids that go into the addresses. */
const newRecords = async () => {
  const unique = crypto.randomUUID();
  const { businessPartner: client } = await get(recruiter, "/business-partners", {
    json: { name: `Client ${unique}`, tax_id: FOR_THE_TEAM, assigned_to: colleague.user.id },
  });
  const job = await get(recruiter, "/recruiter/jobs", {
    json: {
      title: "Every route",
      description: `Text ${FOR_THE_TEAM}`,
      company_name: "Acme",
      location: "Remote",
      job_type: "full_time",
      status: "active",
      vendor_eligible: true,
      business_partner_id: client.id,
      account_manager_id: colleague.user.id,
    },
  });
  const { teamMember } = await get(recruiter, `/recruiter/jobs/${job.id}/team-members`, {
    json: { user_id: colleague.user.id, role: "other" },
  });
  const { contact } = await get(recruiter, `/business-partners/${client.id}/contacts`, { json: { name: "Contact" } });
  const { candidate: added } = await get(recruiter, "/candidate-search", {
    json: { email: `added${unique}@example.com`, first_name: "Added", last_name: "Person" },
  });
  const pooled = await get(vendor, "/vendor/candidates", {
    json: { email: `pooled${unique}@example.com`, first_name: "Pooled", last_name: "Person" },
  });

  const { submission_id: applied } = await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} });
  const { submission_id: sent } = await get(vendor, `/vendor/jobs/${job.id}/submit`, {
    json: { candidate_id: pooled.candidate_id },
  });
  const schedule = { submission_id: applied, scheduled_at: later(2), interviewer_id: interviewer.user.id };
  const { interview } = await get(recruiter, "/interviews", { json: schedule });
  await get(recruiter, `/interviews/${interview.id}`, put({ feedback: FOR_THE_INTERVIEWER }));
  for (const id of [applied, sent]) {
    await get(recruiter, `/recruiter/submissions/${id}/status`, put({ status: "offered" }));
  }
  const { placements } = await get(recruiter, "/placements?limit=100");
  const placementOf = (id) => placements.find(({ submission_id }) => submission_id === id).id;

  const task = await get(recruiter, "/recruiter/tasks", { json: { title: `Call ${FOR_THE_TEAM}`, job_id: job.id } });
  const { event } = await get(recruiter, "/calendar-events", {
    json: { title: FOR_THE_OWNER, date: later(1).slice(0, 10), start_time: "10:00", end_time: "11:00" },
  });
  const { user: me } = await get(recruiter, "/auth/me");
  const { ticket } = await get(recruiter, "/tickets", {
    json: { title: "Help", description: FOR_THE_OWNER, category: "Other", assignee_id: me.id },
  });
  await get(recruiter, "/emails", { json: { candidate_id: added.id, subject: "Hello", text: FOR_THE_OWNER } });
  const { sent_emails } = await get(recruiter, "/emails");
  const note = async (path) => {
    await get(recruiter, `${path}/notes`, { json: { title: "t", content: FOR_THE_OWNER, isPrivate: true } });
    const open = { title: "t", content: "For whoever reads notes here" };
    return (await get(recruiter, `${path}/notes`, { json: open })).notes_history.at(-1).id;
  };

  const { connection } = await get(recruiter, "/automation-connections", {
    json: { name: FOR_THE_OWNER, url: "https://example.invalid/hook" },
  });
  const { template: page } = await get(recruiter, "/automation-templates", {
    json: { name: "Page", kind: "document", module: "ticket", title: "A", content: { blocks: [{ type: "line" }] } },
  });
  const { automation } = await get(recruiter, "/automations", {
    json: {
      name: FOR_THE_OWNER,
      event_type: "ticket.created",
      actions: [
        { kind: "document", template_id: page.id },
        { kind: "webhook", connection_id: connection.id },
      ],
    },
  });
  const { eventType } = await get(recruiter, "/automation-event-types", {
    json: { name: FOR_THE_OWNER, module: "job", field: "priority", to_value: "high" },
  });
  const { run } = await get(recruiter, `/automations/${automation.id}/test`, { method: "POST" });
  const { template } = await get(recruiter, "/automation-templates", {
    json: { name: FOR_THE_OWNER, kind: "email", module: "job", title: "Hi", content: { blocks: [{ type: "line" }] } },
  });
  const { template: incoming } = await get(recruiter, "/automation-templates", {
    json: {
      name: FOR_THE_OWNER,
      kind: "import",
      module: "job",
      content: {
        theirs: { list: "", fields: [{ path: "t", type: "text" }] },
        fields: [{ name: "title", text: "{{t}}" }],
      },
    },
  });
  const { address: open } = await get(recruiter, `/automation-templates/${incoming.id}/incoming`, {
    method: "PUT",
    json: { is_active: true },
  });

  // Of someone without interviews, because whoever has the address may read them.
  const { url: calendar } = await get(stranger.token, "/calendar-account/link", { method: "POST" });

  const resume = new FormData();
  resume.append("resume", new Blob(["%PDF-1.4 resume"], { type: "application/pdf" }), "resume.pdf");
  await get(candidate, "/candidate/resume/upload", { form: resume });
  const skill = await get(candidate, "/skills", { json: { skill_name: `Skill ${unique}`, category: "technical" } });
  const experience = await get(candidate, "/experience", {
    json: { job_title: "Dev", company_name: "Co", start_date: "2020-01-01", description: ABOUT_THE_CANDIDATE },
  });
  const [{ id: resumeId }] = (await get(candidate, "/candidate/resumes")).resumes;

  const newcomer = await newAccount("recruiter");
  const { companies } = await get(PEOPLE.boss, "/companies");
  const department = await get(PEOPLE.boss, "/departments", { json: { name: `Department ${unique}` } });
  const role = await get(PEOPLE.boss, "/roles", {
    json: { name: `Role ${unique.slice(0, 8)}`, reach: "own", permissions: ["jobs.view"] },
  });

  const isVendor = (name) => VENDORS.includes(name);
  const placementFor = (name) => placementOf(isVendor(name) ? sent : applied);
  const submissionFor = (name) => (isVendor(name) ? sent : applied);
  /** By how the address starts: the record in it, and a note on that record. */
  const inAddress = {
    "/automation-connections": { id: () => connection.id },
    "/automation-event-types": { id: () => eventType.id },
    "/automation-events": { id: () => run.event.id },
    "/automation-outputs": { id: () => run.steps[0].id },
    "/automation-runs": { id: () => run.id },
    "/automation-templates": { id: () => template.id },
    "/automations": { id: () => automation.id },
    "/business-partners": { id: () => client.id, note: await note(`/business-partners/${client.id}`) },
    "/candidate-search": { id: () => added.id },
    "/companies": { id: () => companies[0].id },
    "/candidate/resumes": { id: () => resumeId },
    "/experience": { id: () => experience.experience.id },
    "/interviews": { id: () => interview.id, note: await note(`/interviews/${interview.id}`) },
    "/jobs": { id: () => job.id },
    "/placements": { id: placementFor, note: await note(`/placements/${placementOf(applied)}`) },
    "/recruiter/jobs": { note: await note(`/recruiter/jobs/${job.id}`) },
    "/recruiter/submissions": { note: await note(`/recruiter/submissions/${applied}`) },
    "/skills": { id: () => skill.skill.id },
    "/team": { id: () => newcomer.user.id },
    "/departments": { id: () => department.id },
    "/roles": { id: () => role.id },
    "/submissions": { id: submissionFor },
  };
  const named = {
    jobId: () => job.id,
    submissionId: submissionFor,
    teamMemberId: () => teamMember.id,
    contactId: () => contact.id,
    candidateId: () => pooled.candidate_id,
    taskId: () => task.id,
    eventId: () => event.id,
    ticketId: () => ticket.id,
    emailId: () => sent_emails[0].id,
    attachmentId: () => nobodysId,
    agentId: () => nobodysId,
    module: () => "job",
    recordId: () => job.id,
    resumeId: () => nobodysId,
    key: () => open.url.split("/").at(-1),
    file: () => calendar.split("/").at(-1),
    token: () => stopLinkOf(pooled.candidate_id),
    provider: () => "google",
    feature: () => "jobs",
  };
  return {
    clientId: client.id,
    submissionFor,
    address: (path, name) => {
      const record = Object.entries(inAddress).find(([start]) => path.startsWith(`${start}/`))?.[1];
      return path.replace(/:(\w+)/g, (_, key) => {
        const id = key === "id" ? record?.id?.(name) : key === "noteId" ? record?.note : named[key]?.(name);
        assert(id, `${path}: no record for :${key}`);
        return id;
      });
    },
  };
};

/** The proof in the link with which a candidate stops emails, signed as the server under test does. */
const stopLinkOf = (candidateId) => {
  const key = Buffer.from(hkdfSync("sha256", "only-for-tests", "", "stop-emails", 32));
  return `${candidateId}.${createHmac("sha256", key).update(candidateId).digest("base64url")}`;
};

const RULE_OF = new Map(
  execFileSync(process.execPath, ["node_modules/ts-node/dist/bin.js", "-T", "src/scripts/listRoutes.ts"], {
    cwd: join(import.meta.dirname, ".."),
    encoding: "utf8",
  })
    .split("\n")
    .map((line) => line.match(/^((?:GET|POST|PUT|PATCH|DELETE) \S+) (\S+)$/))
    .filter(Boolean)
    .map(([, route, rule]) => [route, rule]),
);

const records = await newRecords();
const seen = [];

/** Sends a request that says as little as it can: enough to get past the door, too little to change much. */
const knock = async (route, name, { address, submissionFor }) => {
  const [method, path] = route.split(" ");
  const names = {
    ...(["POST /interviews", "POST /placements"].includes(route) && { submission_id: submissionFor(name) }),
    // Enough for the records of others to be looked for.
    ...(name === "rival" && { name: "Theirs", reach: "own", permissions: ["jobs.view"], text: "Every route" }),
  };
  const reply = await call(PEOPLE[name], address(path, name), {
    method,
    json: method === "GET" ? undefined : names,
  });
  if (method === "GET" || name === "rival") seen.push({ name, route, text: reply.text });
  return reply;
};

test("every route is in the list above, and the list has no others", () => {
  const listed = EXPECTED.map(([route]) => route);
  assert.deepEqual(listed.toSorted(), [...new Set(listed)].toSorted(), "listed twice");
  assert.deepEqual(listed.toSorted(), [...RULE_OF.keys()].toSorted());
});

test("everyone a route isn't for is refused", async () => {
  const wrong = [];
  for (const [route, people] of EXPECTED) {
    for (const name of Object.keys(PEOPLE).filter((person) => !people.includes(person))) {
      const { status } = await knock(route, name, records);
      const refused = name === "visitor" ? [401] : [401, 403, 404];
      if (!refused.includes(status)) wrong.push(`${name} ${route}: ${status}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test("everyone a route is for gets in", async () => {
  const wrong = [];
  const tryAs = async (route, name, theirRecords) => {
    const { status, text } = await knock(route, name, theirRecords);
    // Tests have no AI account and no mailbox.
    const isOffline = [502, 503].includes(status) && /ai-|parse|match|estimate|reminder/.test(route);
    // The clock only answers to a key. See automation-incoming.test.mjs.
    const mayBeGone = status === 404 && /:(attachment|resume|agent)Id|automation-clock/.test(route);
    const isIn = isOffline || mayBeGone || (status < 500 && ![401, 403, 404, 429].includes(status));
    if (!isIn) wrong.push(`${name} ${route}: ${status} ${text.slice(0, 120)}`);
  };
  const isRemoval = ([route]) => route.startsWith("DELETE");
  for (const [route, people] of EXPECTED.filter((entry) => !isRemoval(entry))) {
    for (const name of people) await tryAs(route, name, records);
  }
  // Each person removes records of their own set. What hangs from a record goes before the record itself.
  const isParent = (route) => /^DELETE .(jobs|business-partners|candidate-search|vendor.candidates).:\w+$/.test(route);
  const turn = ([route]) => (isParent(route) ? 3 : route.split(":").length > 2 ? 1 : 2);
  const removals = EXPECTED.filter(isRemoval).sort((a, b) => turn(a) - turn(b));
  const sets = [records, await newRecords(), await newRecords()];
  for (const [route, people] of removals) {
    for (const [index, name] of people.entries()) await tryAs(route, name, sets[index % sets.length]);
  }
  assert.deepEqual(wrong, []);
});

test("nobody reads what isn't meant for them, wherever they look", async () => {
  const readers = (words) => [...new Set(seen.filter(({ text }) => text.includes(words)).map(({ name }) => name))];
  const where = (words, people) =>
    seen.filter(({ name, text }) => !people.includes(name) && text.includes(words)).map((r) => `${r.name} ${r.route}`);
  assert.deepEqual(where(FOR_THE_TEAM, `${TEAM} boss`.split(" ")), []);
  assert.deepEqual(where(FOR_THE_INTERVIEWER, `${TEAM} interviewer boss`.split(" ")), []);
  assert.deepEqual(where(FOR_THE_OWNER, ["admin", "owner"]), []);
  assert.deepEqual(where(ABOUT_THE_CANDIDATE, `${RECRUITERS} boss candidate`.split(" ")), []);
  // Another company finds nothing of this one, whatever its administrator opens.
  const { jobs } = await get(recruiter, "/recruiter/jobs?limit=100");
  const { businessPartners } = await get(recruiter, "/business-partners?limit=100");
  const { candidates } = await get(recruiter, "/candidate-search/search?limit=100");
  const { people } = await get(boss.token, "/team");
  const ours = [
    ...[jobs, businessPartners, candidates, people].flatMap((list) => list.map(({ id }) => id)),
    ...[...candidates.map(({ user }) => user), ...people].map(({ email }) => email),
  ];
  assert(ours.length > 20);
  const publicPage = "GET /jobs/:id/public";
  const leaks = seen
    .filter(({ name, route }) => name === "rival" && route !== publicPage)
    .flatMap(({ route, text }) => ours.filter((value) => text.includes(value)).map((value) => `${route} ${value}`));
  assert.deepEqual(leaks, []);
  assert(readers(rival.email).includes("rival"));
  // Recruiters are a name to everyone else. Only a placement has the address of its recruiter.
  const { user: owner } = await get(recruiter, "/auth/me");
  const team = [owner, colleague.user, interviewer.user, stranger.user];
  const outsiders = `visitor ${CANDIDATES} ${VENDORS}`.split(" ");
  const told = (values) =>
    seen
      .filter(({ name, text }) => outsiders.includes(name) && values.some((value) => text.includes(value)))
      .map(({ name, route }) => `${name} ${route}`);
  assert.deepEqual(told([...team.map(({ id }) => id), records.clientId]), []);
  const hasAddress = told(team.map(({ email }) => email));
  assert.deepEqual([...new Set(hasAddress.map((line) => line.split(" /")[1]))].toSorted(), [
    "placements",
    "placements/:id",
  ]);
  assert(seen.every(({ name, text }) => name !== "visitor" || !text.includes("@")));
  // Had nobody read them at all, this would have proved nothing.
  assert(TEAM.split(" ").every((name) => readers(FOR_THE_TEAM).includes(name)));
  assert(readers(FOR_THE_INTERVIEWER).includes("interviewer"));
  assert(readers(FOR_THE_OWNER).includes("owner"));
  assert(readers(ABOUT_THE_CANDIDATE).includes("candidate"));
});

test("the rules a person signs in with are the ones the routes follow", async () => {
  for (const [name, token] of Object.entries(PEOPLE).filter(([, person]) => person)) {
    const { may } = (await get(token, "/auth/me")).user;
    for (const [route, people] of EXPECTED) {
      if (people.includes(name)) assert(may.includes(RULE_OF.get(route)), `${name} ${route}`);
    }
  }
});
