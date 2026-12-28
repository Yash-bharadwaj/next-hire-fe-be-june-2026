import { currentDatabase, inDatabase, type DatabaseName } from "../../config/database";
import { Candidate, Company, Recruiter, sequelize, TeamRole, User, Vendor } from "../../models";
import { hostCompany, roleIn } from "../companies";

/*
 * One person can have an account in both databases, with the same id, address
 * and password. Only the login and who they are goes over, nothing they did.
 */

const LOGIN = [
  "id",
  "email",
  "password",
  "role",
  "status",
  "email_verified",
  "email_verified_at",
  "last_login_at",
  "session_version",
  "created_at",
] as const;
const CANDIDATE = ["first_name", "last_name", "phone"] as const;
const VENDOR = ["company_name", "contact_person_name", "phone", "status"] as const;
const RECRUITER = ["first_name", "last_name", "phone", "job_title", "company_name"] as const;

const INCLUDE = [
  { model: Candidate, as: "candidateProfile", attributes: [...CANDIDATE] },
  { model: Vendor, as: "vendorProfile", attributes: [...VENDOR] },
  {
    model: Recruiter,
    as: "recruiterProfile",
    attributes: [...RECRUITER],
    include: [
      { model: TeamRole, as: "teamRole", attributes: ["name", "is_administrator"] },
      { model: Company, as: "company", attributes: ["is_host", "owner_id"] },
    ],
  },
];

const pick = <Source extends object, Key extends keyof Source>(source: Source, keys: readonly Key[]) =>
  Object.fromEntries(keys.map((key) => [key, source[key]])) as Pick<Source, Key>;

/** Gives an account of this database the same account in another one. */
export const copyAccount = async (userId: string, to: DatabaseName): Promise<void> => {
  if (to === currentDatabase()) throw new Error("This account is there already");
  const user = await User.findByPk(userId, { attributes: [...LOGIN], include: INCLUDE, rejectOnEmpty: true });
  const { candidateProfile, vendorProfile, recruiterProfile } = user;

  await inDatabase(to, async () => {
    const host = await hostCompany();
    const isOurs = !!recruiterProfile?.company?.is_host;
    const place = isOurs ? { company_id: host.id, role_id: (await roleIn(host.id, recruiterProfile.teamRole)).id } : {};
    await sequelize.transaction(async (transaction) => {
      await User.create(pick(user, LOGIN), { transaction });
      if (candidateProfile) {
        const own = { user_id: userId, created_by: userId };
        await Candidate.create({ ...own, ...pick(candidateProfile, CANDIDATE) }, { transaction });
      }
      if (vendorProfile) {
        await Vendor.create({ user_id: userId, ...pick(vendorProfile, VENDOR) }, { transaction });
      }
      if (recruiterProfile) {
        // Whoever isn't with the company that runs the app gets their own when they first come in.
        await Recruiter.create({ user_id: userId, ...pick(recruiterProfile, RECRUITER), ...place }, { transaction });
        if (isOurs && recruiterProfile.company!.owner_id === userId && !host.owner_id) {
          await host.update({ owner_id: userId }, { transaction });
        }
      }
    });
  });
};
