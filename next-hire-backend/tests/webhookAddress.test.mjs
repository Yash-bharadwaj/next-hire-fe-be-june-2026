import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";

/** Runs TypeScript of the server the way the live one does, and gives back what it returns. */
const ask = (code) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      ["-r", "ts-node/register/transpile-only", "-e", `(async () => console.log(JSON.stringify(await (${code})())))()`],
      {
        cwd: join(import.meta.dirname, ".."),
        encoding: "utf8",
        env: { ...process.env, NODE_ENV: "production", AUTOMATION_ALLOW_PRIVATE_ADDRESSES: "true" },
      },
    ),
  );

const PRIVATE =
  "0.0.0.0 10.1.2.3 100.64.0.1 127.0.0.1 169.254.169.254 172.16.0.1 172.31.255.255 192.168.1.1 224.0.0.1 " +
  "255.255.255.255 ::1 :: ::ffff:10.0.0.1 ::ffff:8.8.8.8 fd00::1 fe80::1 64:ff9b::a00:1 2002:a00:1:: 2001:db8::1";
const PUBLIC = "8.8.8.8 1.1.1.1 172.32.0.1 192.167.1.1 2606:4700:4700::1111";

test("only public addresses count as public", () => {
  const check = (list) =>
    ask(`() => { const { isPublicAddress } = require("./src/automations/sendWebhook");
      return ${JSON.stringify(list.split(" "))}.filter(isPublicAddress) }`);
  assert.deepEqual(check(PRIVATE), []);
  assert.deepEqual(check(PUBLIC), PUBLIC.split(" "));
});

test("the live server only accepts public https addresses, also when a name points inside", () => {
  const { wrong, right, byName, byNumber } = ask(`async () => {
    const { urlProblem, sendWebhook } = require("./src/automations/sendWebhook");
    const refuse = ["http://example.com", "ftp://example.com", "https://127.0.0.1", "https://2130706433", "https://0x7f.1",
      "https://[::1]/", "https://[::ffff:127.0.0.1]/", "https://169.254.169.254/latest", "https://me:key@example.com", "x"];
    const code = async (url) => (await sendWebhook(url, "{}", {})).attempt.problem.code;
    return {
      wrong: refuse.filter((url) => !urlProblem(url)),
      right: urlProblem("https://example.com/hook?x=1") ?? null,
      byName: await code("https://localhost:1/"),
      byNumber: await code("https://127.0.0.1:1/"),
    };
  }`);
  assert.deepEqual(wrong, []);
  assert.equal(right, null);
  assert.equal(byName, "unsafe_address");
  assert.equal(byNumber, "unsafe_address");
});
