import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { after, test } from "node:test";

/*
 * What every ready-made integration has to do right, also the ones that are
 * added later. It reads the list itself, so a new integration that forgets one
 * of these rules fails here and never reaches anybody.
 */

process.env.NODE_ENV = "test";
process.env.JWT_SECRET ??= "only-for-tests";
process.env.SQLITE_FILE = ":memory:";
process.env.DB_HOST = "";
process.env.AUTOMATION_ALLOW_PRIVATE_ADDRESSES = "true";
const load = createRequire(import.meta.url);
load("ts-node").register({ transpileOnly: true });
const { INTEGRATIONS, OWN, isAddressOf } = load("../src/automations/integrations.ts");
const { AS_TYPED, inputsOf, nameOfField, prepareCall, sendCall, sendEvent, shownAddress } =
  load("../src/automations/calls.ts");
const { explain, PROBLEMS } = load("../src/automations/problems.ts");
const { TEXT_STYLES } = load("../src/automations/textStyles.ts");
const { AutomationConnection } = load("../src/models");
const { isSealed } = load("../src/automations/secrets.ts");

const SECRET = "Sup3rSecretEnd";
/** Addresses as the systems hand them out. One is needed for each system that gives people an address. */
const ADDRESSES = {
  slack: `https://hooks.slack.com/services/T0/B0/${SECRET}`,
  teams: `https://x1.environment.api.powerplatform.com/workflows/1/triggers/manual/paths/invoke?sig=${SECRET}`,
  twilio: `https://api.twilio.com/2010-04-01/Accounts/AC${SECRET}`,
  zapier: `https://hooks.zapier.com/hooks/catch/1/${SECRET}/`,
  make: `https://hook.eu1.make.com/${SECRET}`,
  n8n: `https://example.app.n8n.cloud/webhook/${SECRET}`,
  webhook: `https://example.com/hook/${SECRET}?key=${SECRET}`,
};
const connected = INTEGRATIONS.filter(({ by, key }) => by === "address" && key !== OWN);
const addressOf = ({ key, address }) => address.fixed ?? ADDRESSES[key];
const connect = (integration) =>
  AutomationConnection.build({
    integration: integration.key,
    name: integration.name,
    url: addressOf(integration),
    signing_secret: "x",
  });
const valuesFor = (operation, text) =>
  Object.fromEntries(inputsOf(operation).map((field) => [field.key, field.type === "number" ? "1" : text]));

for (const integration of connected) {
  const { key, name, guide, steps, start, test: check, operations = [], refusals = [] } = integration;

  test(`${name}: people learn how to connect it, and where to read more`, () => {
    assert(addressOf(integration), `add an address of ${name} to ADDRESSES in this test`);
    assert(isAddressOf(integration, addressOf(integration)), "its own rule refuses its address");
    assert(steps.length > 0 && steps.every((step) => step.endsWith(".")));
    assert(check, "it says what a test does");
    // The address of anybody has no maker who could explain it.
    if (key !== "webhook") assert.match(guide ?? "", /^https:\/\//, "a link to the instructions of its maker");
    if (start) assert.match(start.url, /^https:\/\//);
  });

  test(`${name}: its secret address is stored encrypted, and nobody sees it`, () => {
    const connection = connect(integration);
    assert(isSealed(connection.getDataValue("url")));
    assert.equal(connection.url, addressOf(integration));
    assert(!shownAddress(connection).includes(SECRET));
    for (const operation of operations) {
      const { url } = prepareCall(connection, operation, valuesFor(operation, "x"), AS_TYPED);
      assert(!shownAddress(connection, url).includes(SECRET), operation.name);
    }
  });

  test(`${name}: what it refuses is explained, and with what to do`, () => {
    for (const { code, advice, status } of refusals) {
      assert(PROBLEMS[code], code);
      assert(status >= 400 && advice.endsWith("."), advice);
    }
  });

  for (const operation of operations) {
    test(`${name}, ${operation.name}: odd texts arrive whole, and people read their own words`, () => {
      const text = 'R&D <b>"José" 山田</b> [Offer](https://example.com) *50%*\n<!channel> next line 🎉';
      const call = prepareCall(connect(integration), operation, valuesFor(operation, text), AS_TYPED);
      assert(!("problem" in call), JSON.stringify(call.problem));
      for (const { value } of call.places) assert([text, "1"].includes(value), value);
      if (operation.format !== "form") JSON.parse(call.body);
    });

    test(`${name}, ${operation.name}: a message says how the system reads it, and one that is too long is not sent`, () => {
      for (const field of inputsOf(operation).filter(({ long }) => long)) {
        assert(field.writes, `"${nameOfField(field)}" needs a style from textStyles.ts`);
        const values = { ...valuesFor(operation, "x"), [field.key]: "x".repeat(TEXT_STYLES[field.writes].longest + 1) };
        const { problem } = prepareCall(connect(integration), operation, values, AS_TYPED);
        assert.equal(problem?.code, "value_missing");
        assert.match(problem.detail, /up to [\d,]+ are possible/);
      }
    });
  }
}

test("each style keeps signs from becoming links or calls", () => {
  const { slack, teams } = TEXT_STYLES;
  assert.equal(slack.write("<!channel> R&D"), "&lt;!channel&gt; R&amp;D");
  assert.equal(teams.write("[Offer](https://x.y)"), "[Offer] (https://x.y)");
  assert.equal(teams.write("One\nTwo\n\nThree\n- a\n- b"), "One\n\nTwo\n\nThree\n\n- a\n- b");
});

test("an address of people's own system stays readable, without a key that they put in it", () => {
  const connection = AutomationConnection.build({
    integration: OWN,
    name: "Payroll",
    url: `https://pay.example.com/v1?token=${SECRET}`,
    signing_secret: "x",
  });
  const shown = shownAddress(connection, `https://pay.example.com/v1/people?token=${SECRET}&team=7`);
  assert(shown.startsWith("https://pay.example.com/v1/people?") && shown.includes("team=7"), shown);
  assert(!shown.includes(SECRET));
});

test("a refusal is told in the words of the system that gave it", async () => {
  let reply = {};
  const system = createServer((_request, answer) => answer.writeHead(reply.status).end(reply.text));
  await new Promise((resolve) => system.listen(0, "127.0.0.1", resolve));
  after(() => system.close());
  const ask = async (integration, status, text = "", more = {}) => {
    reply = { status, text };
    const url = `http://127.0.0.1:${system.address().port}/`;
    const connection = AutomationConnection.build({ integration, name: "x", url, signing_secret: "x", ...more });
    const { attempt } = await sendEvent(connection, "{}", {});
    return explain(attempt.problem);
  };
  const twice = await ask("hubspot", 409, '{"category":"CONFLICT"}');
  assert.equal(twice.code, "already_there");
  assert.match(twice.advice, /already has a contact/);
  assert.equal((await ask("slack", 404, "no_service")).code, "gone");
  assert.equal((await ask("slack", 403, "action_prohibited")).code, "not_allowed");
  assert.match((await ask("n8n", 404)).advice, /Publish the workflow/);
  // One that nobody described, without and with a key.
  assert.equal((await ask("webhook", 403)).code, "refused_key");
  assert.equal((await ask("webhook", 403, "", { sign_in: { type: "bearer" } })).code, "not_allowed");
  assert.equal((await ask("webhook", 409)).code, "rejected");
  // What a system says itself is better than our guess.
  const wrong = await ask(
    "hubspot",
    400,
    '{"message":"Not valid: [{…}]","errors":[{"message":"Email address a@b is invalid"}]}',
  );
  assert.deepEqual([wrong.code, wrong.advice], ["rejected", 'It says: "Email address a@b is invalid"']);
  assert.match((await ask("webhook", 400, "<html>")).advice, /technical details/);
});

test("a record that the system has already is changed instead", async () => {
  const asked = [];
  const answers = [409, 200];
  const system = createServer((request, answer) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      asked.push([request.method, request.url, JSON.parse(body).properties.phone]);
      answer.writeHead(answers.shift()).end('{"id":"7"}');
    });
  });
  await new Promise((resolve) => system.listen(0, "127.0.0.1", resolve));
  after(() => system.close());
  const url = `http://127.0.0.1:${system.address().port}`;
  const connection = AutomationConnection.build({ integration: "hubspot", name: "x", url, signing_secret: "x" });
  const operation = INTEGRATIONS.find(({ key }) => key === "hubspot").operations[0];
  const values = { email: "a+b@example.com", phone: "+91 98" };
  const { attempt, cause } = await sendCall(connection, prepareCall(connection, operation, values, AS_TYPED), {
    id: "1",
  });
  assert.deepEqual([attempt.status, attempt.problem, cause], [200, undefined, undefined]);
  assert.deepEqual(asked, [
    ["POST", "/crm/objects/2026-09/contacts", "+91 98"],
    ["PATCH", "/crm/objects/2026-09/contacts/a%2Bb%40example.com?idProperty=email", "+91 98"],
  ]);
});
