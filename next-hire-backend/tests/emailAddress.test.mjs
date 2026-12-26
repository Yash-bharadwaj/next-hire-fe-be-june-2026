import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

const backend = new URL("..", import.meta.url).pathname;

/** Which of these addresses the server leaves out when it sends email. */
const skipped = (addresses, NODE_ENV) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        "-r",
        "ts-node/register/transpile-only",
        "-e",
        `const { isDemoAddress } = require("./src/utils/email");
         process.stdout.write("\\n" + JSON.stringify(${JSON.stringify(addresses)}.filter(isDemoAddress)))`,
      ],
      { cwd: backend, env: { ...process.env, NODE_ENV }, encoding: "utf8" },
    )
      .trim()
      .split("\n")
      .at(-1),
  );

const NO_MAILBOX = ["a@example.com", "a@mail.example.org", "a@team.test", "recruiter_demo@next-hire.com"];
const REAL = ["a@myexample.com", "a@example.co", "a@latest.com"];

test("the live server sends nothing to addresses without a mailbox", () => {
  assert.deepEqual(skipped([...NO_MAILBOX, ...REAL], "production"), NO_MAILBOX);
  assert.deepEqual(skipped(NO_MAILBOX, "test"), []);
});
