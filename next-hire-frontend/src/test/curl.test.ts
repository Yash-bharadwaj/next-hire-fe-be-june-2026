import { describe, expect, it } from "vitest";
import { exampleBody, readExample, withPath } from "@/lib/curl";

describe("examples from documentation", () => {
  it("reads the address, the key, and every field", () => {
    const { address, signIn, secret, operation } = readExample(`curl --request POST \\
      --url 'https://api.payroll.example/v1/companies/{company_id}/employees?notify=true' \\
      -H "Authorization: Bearer abc.def" -H 'Content-Type: application/json' -H "X-Version: 2" \\
      -d '{"firstName": "Asha", "office": {"city": "Pune"}, "seats": 2, "active": true, "tags": ["a"], "lines": [{"text": "It\\"s"}]}'`);
    expect([address, signIn, secret]).toEqual(["https://api.payroll.example", { type: "bearer" }, "abc.def"]);
    expect([operation.method, operation.path, operation.name]).toEqual([
      "POST",
      "/v1/companies/{company_id}/employees",
      "Create employees",
    ]);
    expect(operation.fields.map(({ in: place, name, value, type }) => [place, name, value ?? type])).toEqual([
      ["path", "company_id", "text"],
      ["header", "X-Version", "2"],
      ["query", "notify", "true"],
      ["body", "firstName", "text"],
      ["body", "office.city", "text"],
      ["body", "seats", "number"],
      ["body", "active", true],
      ["body", "tags", "list"],
      ["body", "lines.0.text", "text"],
    ]);
    expect(operation.fields.find(({ name }) => name === "firstName")).toMatchObject({
      label: "First name",
      hint: "Such as Asha",
    });
    expect(JSON.parse(exampleBody(operation.fields)).lines).toEqual([{ text: "{Text}" }]);
  });

  it("knows other ways to sign in, forms and placeholders", () => {
    const form = readExample("curl https://sms.example/send -u AC1:right -d To=+91 -d 'Body=Hi there'");
    expect([form.signIn, form.secret, form.operation.format]).toEqual([
      { type: "basic", username: "AC1" },
      "right",
      "form",
    ]);
    expect(form.operation.fields.map(({ name }) => name)).toEqual(["To", "Body"]);
    const key = readExample('curl "https://x.example/v1/jobs?api_key=$API_KEY&q=" -XGET', "https://x.example/v1/");
    expect([key.address, key.operation.path, key.signIn, key.secret]).toEqual([
      "https://x.example/v1",
      "/jobs",
      { type: "query", name: "api_key" },
      "",
    ]);
    expect(readExample("curl https://x.example/a -H 'X-Api-Key: 12'").signIn).toEqual({
      type: "header",
      name: "X-Api-Key",
    });
  });

  it("never changes what all objects share", () => {
    const { operation } = readExample(
      `curl https://x.example/a -d '{"__proto__": {"hacked": "a"}, "toString": {"hacked": "b"}, "ok": 1}'`,
    );
    expect(exampleBody(operation.fields)).not.toContain('"a"');
    expect(JSON.parse(exampleBody(operation.fields))).toHaveProperty("ok");
    expect("hacked" in {} || "hacked" in Object.prototype.toString).toBe(false);
  });

  it("says what it can't read", () => {
    expect(() => readExample("hello")).toThrow("starts with curl");
    expect(() => readExample("curl -X POST")).toThrow("no address");
    expect(() => readExample("curl https://x.example -d '{bad'")).toThrow("valid JSON");
  });

  it("turns a number in the path into a part that changes", () => {
    const { operation } = readExample('curl -X PATCH https://x.example/v2/people/42/notes/7 -d \'{"a":"b"}\'');
    expect([operation.path, operation.name]).toEqual(["/v2/people/{id}/notes/{id_2}", "Change notes"]);
    expect(operation.fields[0]).toMatchObject({ name: "id", hint: "Such as 42", required: true });
  });

  it("keeps what was said about a name that stays in the path", () => {
    const { operation } = readExample("curl https://x.example/a/:id");
    const named = { ...operation, fields: [{ ...operation.fields[0], label: "Number" }] };
    expect(withPath(named, "/b/{id}/{part}").fields.map(({ label }) => label)).toEqual(["Number", "Part"]);
  });
});
