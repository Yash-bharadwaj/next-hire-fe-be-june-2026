import type { Request } from "express";
import { normalizeEmail } from "validator";
import { candidateOfLink } from "../automations/stopEmails";
import { hashOf } from "../automations/secrets";
import { DATABASES, inDatabase, type DatabaseName } from "../config/database";
import { CalendarLink, FirstMessage, IncomingAddress, Job, Recruiter, User } from "../models";
import { USE_FIELDS, usesAccount } from "../services/accounts/usesAccount";
import { isDemoLogin } from "../utils/email";
import { verifyToken, type JWTPayload } from "../utils/jwt";
import { isUuid } from "../utils/uuid";
import type { RuleName, RULES } from "./rules";

/*
 * Which database a request is about. Whoever is signed in works in the one with
 * their account, and their sign-in says which that is. Everyone else is new, or
 * brings something that is in one of them: an address, a link or a key.
 */

/** The first database that has this. What is in neither belongs to the live one, such as a new sign-up. */
const whereFound = async (look: () => Promise<unknown>): Promise<DatabaseName> => {
  if (DATABASES.length === 1) return "live";
  for (const database of DATABASES) if (await inDatabase(database, look)) return database;
  return "live";
};

/**
 * An address belongs where somebody uses its account. The rest doesn't count:
 * anyone can begin a sign-up with somebody else's address, and the candidates
 * that a recruiter adds get an account that nobody has used yet.
 */
const databaseOfAddress = async (address: unknown): Promise<DatabaseName> => {
  // Written the same way as in the account, see the validation in routes/auth.ts.
  const email = typeof address === "string" && normalizeEmail(address);
  if (!email) return "live";
  if (isDemoLogin(email)) return "demo";
  return whereFound(async () => {
    const user = await User.findOne({ where: { email }, attributes: [...USE_FIELDS] });
    return !!user && usesAccount(user);
  });
};

const databaseOfSignIn = async (claims: JWTPayload | null): Promise<DatabaseName> =>
  claims ? (claims.database ?? databaseOfAddress(claims.email)) : "live";

const databaseOfKey = (key: unknown, look: (hash: string) => Promise<unknown>) =>
  whereFound(async () => typeof key === "string" && (await look(hashOf(key))));

/** The rules without a sign-in, or that work without one. */
type OpenRule = {
  [Name in RuleName]: (typeof RULES)[Name] extends "visitor" | "anyone" ? Name : never;
}[RuleName];

/** What each of them brings along. A new open rule doesn't compile without its line here. */
const BROUGHT: Record<OpenRule, (request: Request) => DatabaseName | Promise<DatabaseName>> = {
  "account.enter": ({ body }) => databaseOfAddress(body?.email),
  "account.stay": ({ body }) => databaseOfSignIn(verifyToken(String(body?.refreshToken), true)),
  "account.join": ({ body }) => databaseOfKey(body?.key, (invite_hash) => Recruiter.count({ where: { invite_hash } })),
  "account.resetPassword": ({ body }) =>
    whereFound(async () => typeof body?.token === "string" && User.count({ where: { reset_token: body.token } })),
  "account.setUp": () => "live",
  "location.view": () => "live",
  "calendar.read": ({ params }) =>
    databaseOfKey(params.file?.replace(/\.ics$/, ""), (key_hash) => CalendarLink.count({ where: { key_hash } })),
  "candidate.stopEmails": ({ params }) => whereFound(() => candidateOfLink(params.token)),
  "automation.sendData": ({ params }) =>
    databaseOfKey(
      params.key,
      async (key_hash) =>
        (await FirstMessage.count({ where: { key_hash } })) || IncomingAddress.count({ where: { key_hash } }),
    ),
  "automation.tick": () => "live", // It wakes the engine of each.
  "job.browse": () => "live",
  "job.viewPublicPage": ({ params }) =>
    whereFound(async () => isUuid(params.id) && Job.count({ where: { id: params.id } })),
};

/** The database for a request, before anything is read from it. `claims` are those of a valid sign-in. */
export const databaseFor = async (rule: RuleName, request: Request, claims: JWTPayload | null) =>
  claims ? databaseOfSignIn(claims) : (BROUGHT[rule as OpenRule]?.(request) ?? "live");
