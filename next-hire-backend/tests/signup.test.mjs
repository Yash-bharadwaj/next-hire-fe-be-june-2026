import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { after, test } from "node:test";
import { PASSWORD, startMailServer, startServer, TEST_OTP } from "./helpers.mjs";

/** Signing up: which addresses can, and what a company tells about itself. */

/** Stands in for a name server. By domain: the answer to each type of question, or nothing when there is no such domain. */
const DOMAINS = {
  "takes-mail.example.net": { MX: ["mail.takes-mail.example.net"] },
  "only-a-site.example.net": { A: ["192.0.2.1"] },
  "wants-none.example.net": { MX: [""] },
  "empty.example.net": {},
  "silent.example.net": "silent",
};
const TYPES = { 1: "A", 15: "MX", 28: "AAAA" };
const packName = (name) =>
  Buffer.concat(
    [...name.split(".").filter(Boolean), ""].map((part) => Buffer.from([part.length, ...Buffer.from(part)])),
  );
const nameServer = createSocket("udp4");
nameServer.on("message", (question, { port, address }) => {
  const labels = [];
  let at = 12;
  for (; question[at]; at += question[at] + 1) labels.push(question.toString("latin1", at + 1, at + 1 + question[at]));
  const type = TYPES[question.readUInt16BE(at + 1)];
  const domain = DOMAINS[labels.join(".").toLowerCase()];
  if (domain === "silent") return;
  const answers = (domain?.[type] ?? []).map((value) => {
    const data =
      type === "MX"
        ? Buffer.concat([Buffer.from([0, 10]), packName(value)])
        : Buffer.from(value.split(".").map(Number));
    const head = Buffer.alloc(12);
    head.writeUInt16BE(0xc00c, 0); // the name in the question
    head.writeUInt16BE(question.readUInt16BE(at + 1), 2);
    head.writeUInt16BE(1, 4);
    head.writeUInt32BE(60, 6);
    head.writeUInt16BE(data.length, 10);
    return Buffer.concat([head, data]);
  });
  const reply = Buffer.concat([question.subarray(0, at + 5), ...answers]);
  reply.writeUInt16BE(domain ? 0x8180 : 0x8183, 2); // fine, or: no such domain
  reply.writeUInt16BE(1, 4);
  reply.writeUInt16BE(answers.length, 6);
  reply.writeUInt32BE(0, 8);
  nameServer.send(reply, port, address);
});
await new Promise((resolve) => nameServer.bind(0, "127.0.0.1", resolve));
after(() => nameServer.close());

const { mails, settings } = await startMailServer();
const { call, get, runSql } = await startServer({
  ...settings,
  MAIL_DNS: `127.0.0.1:${nameServer.address().port}`,
  AUTH_RATE_LIMIT_MAX: "1000",
  EMAIL_RATE_LIMIT_MAX: "1000",
});
const signUp = (email, more = {}) =>
  call(null, "/auth/signup", { json: { email, password: PASSWORD, role: "recruiter", first_name: "Nia", ...more } });
const accountsAt = async (email) => (await runSql("SELECT id FROM users WHERE email = ?", [email])).length;

test("an address that can't receive emails is refused on the form, for every kind of account", async () => {
  for (const role of ["recruiter", "candidate", "vendor"]) {
    for (const domain of ["no-such-domain.example.net", "wants-none.example.net", "empty.example.net"]) {
      const email = `someone@${domain}`;
      const { status, body } = await signUp(email, { role, company_name: "Acme" });
      assert.equal(status, 400, `${role} ${domain}`);
      assert.deepEqual(body.errors, [
        { field: "email", message: "Enter a valid email address. This one can't receive emails" },
      ]);
      assert.equal(await accountsAt(email), 0);
    }
  }
  for (const wrong of ["nobody", "a@b", "a b@takes-mail.example.net"]) assert.equal((await signUp(wrong)).status, 400);
  assert.equal(mails.length, 0);
});

test("every other address gets its code, also when the name servers don't answer", async () => {
  for (const domain of ["takes-mail.example.net", "only-a-site.example.net", "silent.example.net"]) {
    const before = mails.length;
    const { status, body } = await signUp(`someone@${domain}`);
    assert.deepEqual([status, body.data.emailSent, mails.length], [201, true, before + 1], domain);
  }
});

test("a company that signs up is there with all it said, once the address is confirmed", async () => {
  const email = "owner@takes-mail.example.net";
  const company = {
    industry: "Staffing",
    size: "11-50",
    website: "northwind.example.net",
    phone: "+91 98765 43210",
    country: "India",
    state: "Telangana",
    city: "Hyderabad",
    address: "12 Lake Road",
    postal_code: "500081",
    tax_id: "36AAAAA0000A1Z5",
  };
  const { body } = await signUp(email, {
    last_name: "Owner",
    job_title: "Director",
    phone: "+91 91234 56789",
    company_name: "Northwind",
    company,
  });
  const companies = async () => (await runSql("SELECT id FROM companies WHERE name = 'Northwind'")).length;
  assert.equal(await companies(), 0, "nobody has confirmed the address yet");
  const { accessToken: token, user } = await get(null, "/auth/verify-otp", {
    json: { email, otp: TEST_OTP, signupToken: body.data.signupToken },
  });
  assert.equal(await companies(), 1);
  assert.equal(user.team_role, "Administrator");
  assert.ok(user.may.includes("company.editOwn"));
  const { id, ...saved } = (await get(token, "/company")).company;
  assert.deepEqual(saved, { ...company, name: "Northwind", website: "https://northwind.example.net/" });
  const [me] = (await get(token, "/team")).people;
  assert.deepEqual([me.job_title, me.phone, me.role.name], ["Director", "+91 91234 56789", "Administrator"]);
  assert.equal((await get(token, "/recruiter/profile")).user?.recruiterProfile?.company_details ?? null, null);

  // Later it can be changed, and what is left empty goes.
  const change = { name: "Northwind Talent", size: "51-200", website: "" };
  await get(token, "/company", { method: "PUT", json: change });
  const { company: after } = await get(token, "/company");
  assert.deepEqual(
    [after.id, after.name, after.size, after.website, after.city],
    [id, change.name, "51-200", null, null],
  );
  for (const wrong of [{ name: "" }, { name: "A", size: "many" }, { name: "A", website: "nonsense" }]) {
    assert.equal((await call(token, "/company", { method: "PUT", json: wrong })).status, 400, JSON.stringify(wrong));
  }
});

test("details that can't be right are refused before there is an account", async () => {
  const email = "wrong@takes-mail.example.net";
  for (const company of [{ website: "nonsense" }, { size: "huge" }, { phone: "12" }, { tax_id: "x".repeat(41) }]) {
    assert.equal((await signUp(email, { company })).status, 400, JSON.stringify(company));
  }
  assert.equal(await accountsAt(email), 0);
});
