import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import pg from "pg";
import sqlite3 from "sqlite3";

const root = join(import.meta.dirname, "..");
const TS_NODE = join(root, "node_modules/ts-node/dist/bin.js");
export const PASSWORD = "Password@123";
export const TEST_OTP = "123456";

/**
 * With TEST_POSTGRES_URL (npm run test:postgres) every test file gets a new
 * database on that Postgres server, removed afterwards. Otherwise SQLite.
 */
const POSTGRES_URL = process.env.TEST_POSTGRES_URL;

const runOnPostgres = async (database, sql, values) => {
  const url = new URL(POSTGRES_URL);
  url.pathname = `/${database}`;
  const client = new pg.Client({ connectionString: url.href, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    return (await client.query(sql, values)).rows;
  } finally {
    await client.end();
  }
};

const newPostgresDatabase = async () => {
  const name = `next_hire_test_${randomUUID().replaceAll("-", "")}`;
  await runOnPostgres("postgres", `CREATE DATABASE ${name}`);
  const { hostname, port, username, password } = new URL(POSTGRES_URL);
  return {
    DB_HOST: hostname,
    DB_PORT: port || "5432",
    DB_NAME: name,
    DB_USERNAME: decodeURIComponent(username),
    DB_PASSWORD: decodeURIComponent(password),
  };
};

const freePort = () =>
  new Promise((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

/**
 * Starts the server on a free port with its own new database and the demo
 * records. Everything the person has in .env is overruled, so a test never
 * reaches a real database, mailbox or AI account.
 */
export const startServer = async (settings = {}) => {
  const folder = mkdtempSync(join(tmpdir(), "next-hire-test-"));
  const port = await freePort();
  const databaseFile = join(folder, "test.sqlite");
  const postgres = POSTGRES_URL ? await newPostgresDatabase() : undefined;
  const env = {
    ...process.env,
    NODE_ENV: "test",
    PORT: String(port),
    SQLITE_FILE: databaseFile,
    // Most tests let the demo accounts and new ones work together. See databases.test.mjs for the two databases.
    ONE_DATABASE: "true",
    UPLOADS_DIR: join(folder, "uploads"),
    DB_HOST: "",
    ...postgres,
    GEMINI_API_KEY: "",
    EMAIL_PROVIDER: "",
    MAIL_DNS: "off",
    EMAIL_TEST_INBOX: "",
    SMTP_HOST: "",
    SMTP_USER: "",
    SMTP_PASS: "",
    FROM_EMAIL: "",
    STORAGE_PROVIDER: "local",
    FIXED_TEST_OTP: TEST_OTP,
    JWT_SECRET: "only-for-tests",
    JWT_REFRESH_SECRET: "only-for-tests-too",
    RATE_LIMIT_MAX: "100000",
    ...settings,
  };
  execFileSync(process.execPath, [TS_NODE, "-T", "src/scripts/seedDemoData.ts"], { cwd: root, env, stdio: "pipe" });

  const origin = `http://localhost:${port}`;
  let server;
  let log = "";
  const start = async () => {
    const starting = spawn(process.execPath, [TS_NODE, "-T", "src/server.ts"], {
      cwd: root,
      env,
      stdio: ["ignore", "pipe", "ignore"],
    });
    server = starting;
    starting.stdout.on("data", (part) => (log += part));
    for (let attempt = 0; ; attempt++) {
      const up = await fetch(`${origin}/health`).then(
        (reply) => reply.ok,
        () => false,
      );
      if (up) break;
      assert(attempt < 100 && starting.exitCode === null, "the server did not start");
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  };
  const stop = async () => {
    const stopped = new Promise((resolve) => server.once("exit", resolve));
    // A server that ended before has nothing left to wait for.
    if (server.exitCode === null && server.kill()) await stopped;
  };
  /** Starts it again on the same data, with other settings, as an update does. */
  const restart = async (changed = {}) => {
    await stop();
    Object.assign(env, changed);
    await start();
  };
  after(async () => {
    await stop();
    rmSync(folder, { recursive: true, force: true });
    if (!postgres) return;
    for (const name of [postgres.DB_NAME, `${postgres.DB_NAME}_live`]) {
      await runOnPostgres("postgres", `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    }
  });
  await start();

  /** Sends a request as the owner of `token` (null: nobody) and gives back the status and the answer. */
  const call = async (token, path, { method, json, form } = {}) => {
    const reply = await fetch(`${origin}/api/v1${path}`, {
      // So that a request that gets stuck fails under its own name.
      signal: AbortSignal.timeout(60_000),
      method: method ?? (json || form ? "POST" : "GET"),
      headers: {
        ...(token && { authorization: `Bearer ${token}` }),
        ...(json && { "content-type": "application/json" }),
      },
      body: form ?? (json && JSON.stringify(json)),
    });
    const text = await reply.text();
    return {
      status: reply.status,
      text,
      body: reply.headers.get("content-type")?.includes("json") ? JSON.parse(text) : undefined,
    };
  };

  /** The data of a request that has to succeed. */
  const get = async (token, path, options) => {
    const reply = await call(token, path, options);
    assert(reply.status < 300, `${path}: ${reply.status} ${reply.text.slice(0, 300)}`);
    return reply.body.data;
  };

  /**
   * Changes the database directly, for what no route can do yet, such as suspending someone.
   * With `live` it is the one that new accounts are in, when there are two.
   */
  const runSql = (sql, values = [], { live = false } = {}) => {
    if (postgres) {
      let position = 0;
      return runOnPostgres(
        live ? `${postgres.DB_NAME}_live` : postgres.DB_NAME,
        sql.replace(/\?/g, () => `$${++position}`),
        values,
      );
    }
    return new Promise((resolve, reject) => {
      const database = new sqlite3.Database(live ? databaseFile.replace(".sqlite", "-live.sqlite") : databaseFile);
      database.configure("busyTimeout", 5_000);
      database.all(sql, values, (error, rows) => database.close(() => (error ? reject(error) : resolve(rows))));
    });
  };

  const newEmail = (role) => `${role}${randomUUID()}@example.com`;

  /** Someone who signed up and confirmed their email. A recruiter begins a company of their own like this. */
  const signUp = async (role, email, beforeTheyComeIn) => {
    const profile = { first_name: "New", last_name: "Person", company_name: "New Co" };
    const { signupToken } = await get(null, "/auth/signup", { json: { email, password: PASSWORD, role, ...profile } });
    await beforeTheyComeIn?.();
    const { accessToken, refreshToken, user } = await get(null, "/auth/verify-otp", {
      json: { email, otp: TEST_OTP, signupToken },
    });
    return { email, user, token: accessToken, refreshToken };
  };

  /** A company of its own, with the person who signed it up as its administrator. */
  const newCompany = (email = newEmail("owner")) => signUp("recruiter", email);

  /** A new account, linked to nothing yet. Recruiters are colleagues of the demo recruiter, with the usual role. */
  const newAccount = (role, email = newEmail(role)) =>
    signUp(role, email, async () => {
      if (role !== "recruiter") return;
      const host = "(SELECT id FROM companies WHERE is_host)";
      await runSql(
        `UPDATE recruiters SET company_id = ${host},
           role_id = (SELECT id FROM team_roles WHERE is_default AND company_id = ${host})
         WHERE user_id = (SELECT id FROM users WHERE email = ?)`,
        [email],
        { live: env.ONE_DATABASE !== "true" },
      );
    });

  const login = async (email) => (await get(null, "/auth/login", { json: { email, password: PASSWORD } })).accessToken;
  const [recruiter, candidate, vendor] = await Promise.all(
    ["recruiter", "candidate", "vendor"].map((role) => login(`${role}_demo@next-hire.com`)),
  );
  /** What this automation did, the newest first, as the list of events tells it. */
  const runsOf = async (token, automationId) => {
    const { automationEvents } = await get(token, `/automation-events?limit=100&automation_id=${automationId}`);
    return automationEvents.flatMap(({ runs, ...event }) =>
      runs.filter(({ automation }) => automation.id === automationId).map((run) => ({ ...run, event })),
    );
  };
  return {
    origin,
    log: () => log,
    restart,
    call,
    get,
    login,
    newAccount,
    newCompany,
    runSql,
    runsOf,
    uploads: env.UPLOADS_DIR,
    recruiter,
    candidate,
    vendor,
  };
};

/** A mail server that keeps what it gets, and the settings with which the app uses it. */
export const startMailServer = async () => {
  const mails = [];
  const mailServer = createServer((socket) => {
    let text = "";
    let isMessage = false;
    const say = (line) => socket.write(`${line}\r\n`);
    say("220 test");
    socket.on("error", () => {});
    socket.on("data", (part) => {
      text += part;
      for (;;) {
        const end = text.indexOf(isMessage ? "\r\n.\r\n" : "\r\n");
        if (end < 0) return;
        const line = text.slice(0, end);
        text = text.slice(end + (isMessage ? 5 : 2));
        if (isMessage) {
          mails.push(line);
          isMessage = false;
          say("250 kept");
        } else if (/^EHLO/i.test(line)) {
          say("250-test");
          say("250 AUTH PLAIN");
        } else if (/^AUTH/i.test(line)) say("235 welcome");
        else if (/^DATA/i.test(line)) {
          isMessage = true;
          say("354 go on");
        } else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
        else say("250 fine");
      }
    });
  });
  await new Promise((resolve) => mailServer.listen(0, "127.0.0.1", resolve));
  after(() => mailServer.close());
  const settings = {
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(mailServer.address().port),
    SMTP_USER: "test",
    SMTP_PASS: "test",
    FROM_EMAIL: "app@example.com",
  };
  return { mails, settings };
};
