import { createHmac } from "node:crypto";
import { inCompany } from "../../config/company";
import { createError } from "../../middleware/errorHandler";
import { Recruiter, User } from "../../models";
import { appUrl } from "../../utils/appUrl";
import { isDemoAddress } from "../../utils/email";
import { getJwtSecret } from "../../utils/jwt";
import { logger } from "../../utils/logger";
import { ADMINISTRATOR, hostCompany, roleIn } from "../companies";
import { remember } from "./changes";
import { sameText } from "./invitations";
import { changeTeam, loadTeam, statusOf } from "./members";

/**
 * Only an administrator can make someone an administrator, so the first one
 * needs another way in: a link in the log of the server, which only whoever
 * runs it can read. It stops working as soon as there is an administrator.
 */
const setupKey = () => createHmac("sha256", getJwtSecret()).update("first-administrator").digest("base64url");

/** The people of the company that runs the app. */
const loadOurTeam = async () => inCompany(await hostCompany(), loadTeam);

const hasAdministrator = async () =>
  (await loadOurTeam()).some((one) => one.teamRole?.is_administrator && statusOf(one) === "active");

export const assertMaySetUp = async (key: string) => {
  if (!sameText(key, setupKey()) || (await hasAdministrator())) {
    throw createError("This link is no longer valid. An administrator can give you access", 410);
  }
};

export const logSetupLink = async () => {
  const team = await loadOurTeam();
  const count = (status: string) => team.filter((one) => statusOf(one) === status).length;
  logger.info(`Team: ${count("active")} active, ${count("invited")} invited, ${count("deactivated")} deactivated`);
  if (await hasAdministrator()) return;
  logger.warn(`There is no administrator yet. Set one up at ${appUrl()}/set-up?key=${setupKey()}`);
};

export interface FirstAdministrator {
  key: string;
  email: string;
  first_name: string;
  last_name: string | null;
  /** Hashed already. */
  password: string;
  /** Whether it is the password of an account. */
  opens: (user: User) => Promise<boolean>;
}

/** Makes a new account, or one that is already in the team, the administrator. Gives back its id. */
export const setUpAdministrator = async ({ key, email, opens, ...details }: FirstAdministrator): Promise<string> => {
  await assertMaySetUp(key);
  if (isDemoAddress(email)) throw createError("A demo account can't be the administrator. Use your own address", 409);
  const known = await User.findOne({ where: { email } });
  if (known && known.role !== "recruiter") {
    throw createError("This address belongs to a candidate or vendor. Use another one", 409);
  }
  if (known?.email_verified && !(await opens(known))) {
    throw createError("This address already has an account. Enter the password of that account", 401);
  }

  return changeTeam(async (transaction) => {
    await assertMaySetUp(key);
    const { password, first_name, last_name } = details;
    const isOpen = { status: "active", email_verified: true, last_login_at: new Date() } as const;
    let user = known;
    if (!user) {
      user = await User.create(
        { email, password, role: "recruiter", ...isOpen, email_verified_at: new Date() },
        { transaction },
      );
    } else {
      await user.update({ ...isOpen, ...(!user.email_verified && { password }) }, { transaction });
    }
    // Whoever runs the server can open the link, so they belong to the company that runs the app.
    const host = await hostCompany(transaction);
    const role = await roleIn(host.id, ADMINISTRATOR, transaction);
    const profile = {
      first_name,
      last_name,
      role_id: role.id,
      company_id: host.id,
      invite_hash: null,
      invite_expires_at: null,
    };
    const [person, isNew] = await Recruiter.findOrCreate({
      where: { user_id: user.id },
      defaults: { user_id: user.id, ...profile },
      transaction,
    });
    if (!isNew) await person.update(profile, { transaction });
    if (!host.owner_id) await host.update({ owner_id: user.id }, { transaction });
    await remember(user.id, [{ kind: "role", new_value: role.name }], undefined, transaction);
    return user.id;
  });
};
