import { Op } from "sequelize";
import { Candidate, Recruiter, User, Vendor } from "../models";

/** Display names for user ids: the person's name, a vendor's company, or the email. */
export const userNames = async (userIds: string[]): Promise<Map<string, string>> => {
  if (userIds.length === 0) return new Map();
  const users = await User.findAll({
    where: { id: { [Op.in]: userIds } },
    attributes: ["id", "email"],
    include: [
      { model: Recruiter, as: "recruiterProfile", attributes: ["first_name", "last_name"], required: false },
      { model: Candidate, as: "candidateProfile", attributes: ["first_name", "last_name"], required: false },
      { model: Vendor, as: "vendorProfile", attributes: ["company_name"], required: false },
    ],
  });
  return new Map(
    users.map((user) => {
      const { first_name, last_name } = user.recruiterProfile ?? user.candidateProfile ?? {};
      const name = [first_name, last_name].filter(Boolean).join(" ") || user.vendorProfile?.company_name;
      return [user.id, name || user.email];
    }),
  );
};
