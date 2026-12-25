import { describe, expect, it } from "vitest";
import { readDescription } from "@/lib/openapi";

const NEW = `
openapi: 3.1.0
info: { title: People API }
servers: [{ url: "https://{region}.people.example/v1/", variables: { region: { default: eu } } }]
security: [{ key: [] }]
paths:
  /people/{id}:
    parameters: [{ $ref: "#/components/parameters/Id" }]
    patch:
      summary: Change a person.
      tags: [people]
      parameters:
        - { name: X-Version, in: header, required: true, schema: { type: string, default: "2" } }
        - { name: notify, in: query, schema: { type: boolean } }
      requestBody:
        content:
          application/json:
            schema:
              allOf:
                - $ref: "#/components/schemas/Person"
                - { type: object, required: [reason], properties: { reason: { type: string, enum: [new, left] } } }
  /people/{id}/photo:
    post:
      requestBody: { content: { multipart/form-data: { schema: { type: object } } } }
components:
  parameters:
    Id: { name: id, in: path, required: true, schema: { type: integer }, description: Of the person. More text. }
  securitySchemes:
    key: { type: apiKey, in: header, name: X-Api-Key }
  schemas:
    Person:
      type: object
      required: [name, kind]
      properties:
        id: { type: string, readOnly: true }
        name: { type: string, example: Asha }
        kind: { const: person }
        started: { type: [string, "null"], format: date }
        address: { type: object, properties: { city: { type: string } } }
        phones: { type: array, items: { type: object, properties: { number: { type: string } } } }
        tags: { type: array, items: { type: string } }
        manager: { $ref: "#/components/schemas/Person" }
`;

describe("the API file of a system", () => {
  it("reads actions, fields and the way to sign in from YAML", async () => {
    const { name, address, signIn, operations, leftOut } = await readDescription(NEW);
    expect([name, address, signIn]).toEqual([
      "People API",
      "https://eu.people.example/v1",
      { type: "header", name: "X-Api-Key" },
    ]);
    expect([operations.length, leftOut]).toEqual([1, 1]);
    const [{ name: action, method, path, group, fields }] = operations;
    expect([action, method, path, group]).toEqual(["Change a person", "PATCH", "/people/{id}", "people"]);
    expect(
      fields.map(({ in: place, name: field, value, type, required }) => [place, field, value ?? type, !!required]),
    ).toEqual([
      ["path", "id", "number", true],
      ["header", "X-Version", "2", false],
      ["body", "name", "text", true],
      ["body", "kind", "person", false],
      ["body", "reason", "text", true],
      ["query", "notify", "yes_no", false],
      ["body", "started", "date", false],
      ["body", "address.city", "text", false],
      ["body", "phones.0.number", "text", false],
      ["body", "tags", "list", false],
      // A person inside a person, but no further.
      ["body", "manager.name", "text", false],
      ["body", "manager.started", "date", false],
      ["body", "manager.address.city", "text", false],
      ["body", "manager.phones.0.number", "text", false],
      ["body", "manager.tags", "list", false],
    ]);
    expect(fields[0].hint).toBe("Of the person.");
    expect(fields.find((field) => field.name === "reason")?.hint).toBe("One of: new, left");
  });

  it("reads the older Swagger, with forms", async () => {
    const { address, signIn, operations } = await readDescription(
      JSON.stringify({
        swagger: "2.0",
        host: "sms.example",
        basePath: "/v2",
        schemes: ["https"],
        securityDefinitions: {
          app: { type: "oauth2", flow: "application", tokenUrl: "https://sms.example/token", scopes: { send: "" } },
        },
        paths: {
          "/send": {
            post: {
              operationId: "messages.sendText",
              consumes: ["application/x-www-form-urlencoded"],
              parameters: [
                { name: "To", in: "formData", type: "string", required: true },
                { name: "Body", in: "formData", type: "string", maxLength: 1600 },
              ],
            },
          },
        },
      }),
    );
    expect([address, signIn]).toEqual([
      "https://sms.example/v2",
      { type: "client", token_url: "https://sms.example/token", client_id: "", scope: "send" },
    ]);
    expect(operations[0]).toMatchObject({ name: "Messages send text", format: "form" });
    expect(operations[0].fields.map(({ name, required, long }) => [name, !!required, !!long])).toEqual([
      ["To", true, false],
      ["Body", false, true],
    ]);
  });

  it("says when it is another kind of file", async () => {
    await expect(readDescription('{"jobs": []}')).rejects.toThrow("isn't an OpenAPI");
    await expect(readDescription("{ broken")).rejects.toThrow("neither valid JSON");
  });
});
