import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Transaction } from "sequelize";
import type { Viewer } from "../../access/viewer";
import { layOutEmail } from "../../automations/documents/email";
import { toPlainText } from "../../automations/documents/text";
import type { FilledBlock } from "../../automations/types";
import { hashOf } from "../../automations/secrets";
import { acrossCompanies } from "../../config/company";
import { createError } from "../../middleware/errorHandler";
import { Recruiter, User } from "../../models";
import { appUrl } from "../../utils/appUrl";
import { sendEmail } from "../../utils/email";
import { applyEdit, remember, type PersonEdit } from "./changes";
import { changeTeam, loadTeam, nameOf, statusOf, type TeamRecord } from "./members";
import { actorIn, assertMayChange, assertMayGive, findIn, findRole, type Actor } from "./rules";

const VALID_DAYS = 7;

export interface NewPerson extends PersonEdit {
  email: string;
  role_id: string;
}

/** What the inviter gets back. The link is only known now: the database keeps no more than its hash. */
export interface Invitation {
  id: string;
  email: string;
  link: string;
  sent: boolean;
}

const newKey = () => {
  const key = randomBytes(24).toString("base64url");
  const invite_expires_at = new Date(Date.now() + VALID_DAYS * 24 * 60 * 60 * 1000);
  return { key, fields: { invite_hash: hashOf(key), invite_expires_at } };
};

const linkOf = (key: string) => `${appUrl()}/accept-invitation?key=${key}`;

const ROLE_NAMES: Record<User["role"], string> = {
  candidate: "candidate",
  vendor: "vendor",
  recruiter: "team member",
  admin: "platform administrator",
};

const assertFreeAddress = async (email: string, companyId: string | null | undefined, transaction: Transaction) => {
  const known = await acrossCompanies(() =>
    User.findOne({ where: { email }, include: [{ model: Recruiter, as: "recruiterProfile" }], transaction }),
  );
  if (!known) return;
  const { recruiterProfile: profile, role, email_verified, status } = known;
  if (profile?.company_id && profile.company_id !== companyId) {
    throw createError(`${email} already has an account with another company. Use another email address`, 409);
  }
  if (role === "recruiter" && status === "suspended") {
    throw createError(`${email} belongs to someone who was deactivated. Activate them instead`, 409);
  }
  if (role === "recruiter" && !email_verified && profile?.invite_hash) {
    throw createError(`${email} has already been invited`, 409);
  }
  // Somebody began to sign up with this address and never confirmed that it is theirs.
  if (role === "recruiter" && !email_verified) return known.destroy({ transaction });
  if (role === "recruiter") throw createError(`${email} is already in the team`, 409);
  throw createError(`${email} already has an account as a ${ROLE_NAMES[role]}. Use another email address`, 409);
};

/** Adds someone to a team that was loaded in this transaction. */
export const addPerson = async (
  team: TeamRecord[],
  actor: Actor,
  { email, role_id, ...details }: NewPerson,
  transaction: Transaction,
) => {
  const { company_id } = actor.self;
  await assertFreeAddress(email, company_id, transaction);
  const role = await findRole(role_id, transaction);
  assertMayGive(actor, role);
  const { key, fields } = newKey();
  const user = await User.create(
    // Not the hash of anything, so no password opens this account until its owner chooses one.
    { email, password: `!${randomBytes(24).toString("hex")}`, role: "recruiter", status: "inactive" },
    { transaction },
  );
  const person = (await Recruiter.create(
    { user_id: user.id, role_id, company_id, ...fields },
    { transaction },
  )) as TeamRecord;
  person.user = Object.assign(user, { email });
  person.teamRole = role;
  team.push(person);
  await applyEdit(team, actor, person, details, transaction);
  await remember(user.id, [{ kind: "invited", new_value: email }], actor.self, transaction);
  return { person, key };
};

export const sendInvitation = async (person: TeamRecord, key: string, inviter: TeamRecord): Promise<Invitation> => {
  const link = linkOf(key);
  const { email } = person.user;
  const from = nameOf(inviter);
  const blocks: FilledBlock[] = [
    { type: "text", text: `Hi ${person.first_name || "there"},` },
    {
      type: "text",
      text: `${from} has invited you to work together in The Next Hire. Choose a password to join the team.`,
    },
    { type: "button", label: "Accept Invitation", url: link },
    {
      type: "text",
      text: `This invitation is valid for ${VALID_DAYS} days. If you didn't expect this, you can ignore it.`,
    },
  ];
  const title = `${from} invited you to The Next Hire`;
  const sent = await sendEmail({
    to: email,
    subject: title.replace(/\s+/g, " "),
    text: toPlainText(blocks),
    html: (await layOutEmail({ title: "You're invited", blocks })).html,
    replyTo: inviter.user.email,
  });
  return { id: person.user_id, email, link, sent };
};

export const invite = async (viewer: Viewer, details: NewPerson): Promise<Invitation> => {
  const { person, key, inviter } = await changeTeam(async (transaction) => {
    const team = await loadTeam(transaction);
    const actor = actorIn(team, viewer);
    return { ...(await addPerson(team, actor, details, transaction)), inviter: actor.self };
  });
  return sendInvitation(person, key, inviter);
};

const assertInvited = (person: TeamRecord) => {
  if (statusOf(person) !== "invited") throw createError(`${nameOf(person)} has already joined the team`, 409);
};

/** A new link, which replaces the one before. Also to another address, when the first one was mistyped. */
export const inviteAgain = async (viewer: Viewer, id: string, email?: string): Promise<Invitation> => {
  const { person, key, inviter } = await changeTeam(async (transaction) => {
    const team = await loadTeam(transaction);
    const actor = actorIn(team, viewer);
    const person = findIn(team, id);
    assertInvited(person);
    assertMayChange(actor, person);
    if (email && email !== person.user.email) {
      await assertFreeAddress(email, person.company_id, transaction);
      await person.user.update({ email }, { transaction });
    }
    const { key, fields } = newKey();
    await person.update(fields, { transaction });
    await remember(id, [{ kind: "invited", new_value: person.user.email }], actor.self, transaction);
    return { person, key, inviter: actor.self };
  });
  return sendInvitation(person, key, inviter);
};

/** Takes an invitation back. Whoever would have reported to this person reports to the next one up. */
export const withdrawInvitation = (viewer: Viewer, id: string) =>
  changeTeam(async (transaction) => {
    const team = await loadTeam(transaction);
    const actor = actorIn(team, viewer);
    const person = findIn(team, id);
    assertInvited(person);
    assertMayChange(actor, person);
    for (const report of team.filter(({ manager_id }) => manager_id === id)) {
      await applyEdit(team, actor, report, { manager_id: person.manager_id ?? null }, transaction);
    }
    await person.user.destroy({ transaction });
  });

/** The person behind a link, or undefined when it was replaced, used or is too old. */
const findInvited = async (key: string, transaction?: Transaction): Promise<TeamRecord | undefined> => {
  const invite_hash = hashOf(key);
  const team = await loadTeam(transaction);
  const person = team.find((one) => one.invite_hash && sameText(one.invite_hash, invite_hash));
  const isValid = person?.invite_expires_at && new Date(person.invite_expires_at) > new Date();
  return isValid && statusOf(person) === "invited" ? person : undefined;
};

export const sameText = (one: string, other: string) =>
  one.length === other.length && timingSafeEqual(Buffer.from(one), Buffer.from(other));

const NOT_VALID = "This invitation has expired or was replaced. Ask for a new one";

export const readInvitation = async (key: string) => {
  const person = await findInvited(key);
  if (!person) throw createError(NOT_VALID, 410);
  const { first_name, last_name, user } = person;
  return { email: user.email, first_name: first_name || null, last_name: last_name || null };
};

/** Opens the account with the password its owner chose, and gives back its id. */
export const acceptInvitation = (
  key: string,
  { password, first_name, last_name }: { password: string; first_name: string; last_name: string | null },
): Promise<string> =>
  changeTeam(async (transaction) => {
    const person = await findInvited(key, transaction);
    if (!person) throw createError(NOT_VALID, 410);
    await person.update({ first_name, last_name, invite_hash: null, invite_expires_at: null }, { transaction });
    await person.user.update(
      { password, status: "active", email_verified: true, email_verified_at: new Date(), last_login_at: new Date() },
      { transaction },
    );
    await remember(person.user_id, [{ kind: "joined" }], undefined, transaction);
    return person.user_id;
  });
