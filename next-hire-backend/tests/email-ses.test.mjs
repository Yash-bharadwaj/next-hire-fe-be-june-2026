import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { startServer } from "./helpers.mjs";

/** Stands in for Amazon's email service. It keeps what it gets, and can refuse like the real one. */
const sent = [];
let refusal;
const amazon = createServer((request, reply) => {
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    reply.setHeader("content-type", "application/json");
    if (refusal) {
      reply.setHeader("x-amzn-errortype", "MessageRejected");
      return reply.writeHead(400).end(JSON.stringify({ message: refusal }));
    }
    sent.push(JSON.parse(body));
    reply.end(JSON.stringify({ MessageId: "1" }));
  });
});
await new Promise((resolve) => amazon.listen(0, "127.0.0.1", resolve));
after(() => amazon.close());

const INBOX = "tester@example.com";
const { get, call, runsOf, recruiter, candidate } = await startServer({
  EMAIL_PROVIDER: "ses",
  EMAIL_TEST_INBOX: INBOX,
  FROM_EMAIL: "app@example.com",
  AWS_ENDPOINT_URL_SESV2: `http://127.0.0.1:${amazon.address().port}`,
  AWS_ACCESS_KEY_ID: "only-for-tests",
  AWS_SECRET_ACCESS_KEY: "only-for-tests",
  AUTOMATION_NIGHT: "off",
});

/** Lets the demo candidate apply for a new job, and gives back the run of the automation. */
const applyAndWait = async ({ id }, status) => {
  const job = await get(recruiter, "/recruiter/jobs", {
    json: {
      title: "Baker",
      description: "Bread",
      company_name: "Acme",
      location: "Pune",
      job_type: "full_time",
      status: "active",
    },
  });
  await get(candidate, `/candidate/jobs/${job.id}/apply`, { json: {} });
  for (let attempt = 0; attempt < 100; attempt++) {
    const run = (await runsOf(recruiter, id)).find((one) => one.status === status);
    if (run) return (await get(recruiter, `/automation-runs/${run.id}`)).run;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`no run that is ${status}`);
};

test("emails go out through Amazon, and all to one inbox while trying things out", async () => {
  const { template } = await get(recruiter, "/automation-templates", {
    json: {
      kind: "document",
      module: "submission",
      name: "Details",
      title: "Details",
      content: { blocks: [{ type: "text", text: "For {{job.title}}" }], paper: { size: "A4", direction: "portrait" } },
    },
  });
  const { automation } = await get(recruiter, "/automations", {
    json: {
      name: "Thank them",
      event_type: "submission.created",
      is_active: true,
      actions: [
        {
          kind: "email",
          to: "candidate",
          title: "Thanks for {{job.title}}",
          text: "Hello",
          attachment_id: template.id,
        },
      ],
    },
  });
  await applyAndWait(automation, "done");
  assert.equal(sent.length, 1);
  const [{ Destination, Content, FromEmailAddress }] = sent;
  assert.deepEqual(Destination.ToAddresses, [INBOX]);
  assert.match(FromEmailAddress, /<app@example\.com>$/);
  // Long lines are broken up in an email.
  const email = Buffer.from(Content.Raw.Data, "base64").toString().replaceAll("=\r\n", "").replaceAll("\r\n ", " ");
  assert(email.includes("Subject: [To candidate_demo@next-hire.com] Thanks for Baker"));
  assert(email.includes("Reply-To: recruiter_demo@next-hire.com"));
  assert(email.includes("List-Unsubscribe: <"));
  assert(email.includes("filename=Details.pdf"));
  assert(email.includes(Buffer.from("%PDF-1").toString("base64")));
  assert(email.includes(">Stop these emails</a>"), "a text of its own has the look of a template too");

  refusal =
    "Email address is not verified. The following identities failed the check in region US-EAST-1: x@example.com";
  const run = await applyAndWait(automation, "failed");
  assert.equal(run.steps[0].problem.code, "email_unverified");

  const hello = await get(recruiter, "/automation-templates", {
    json: {
      kind: "email",
      module: "job",
      name: "Hello",
      title: "Hello",
      content: { blocks: [{ type: "text", text: "Hello" }] },
    },
  });
  const { status, body } = await call(recruiter, `/automation-templates/${hello.template.id}/test`, { method: "POST" });
  assert.equal(`${status} ${body.message}`, "502 The email service may not send to this address yet");
});
