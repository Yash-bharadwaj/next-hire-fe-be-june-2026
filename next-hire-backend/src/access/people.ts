import { Op } from "sequelize";
import { User } from "../models";
import { createError } from "../middleware/errorHandler";
import { isUuid } from "../utils/uuid";

/** Refuses a request that puts a candidate, a vendor or nobody known on a record. Empty values clear a field. */
export const assertRecruiters = async (ids: unknown[]): Promise<void> => {
  const named = [...new Set(ids.filter((id) => id !== undefined && id !== null && id !== ""))];
  if (named.length === 0) return;
  const known = named.every(isUuid)
    ? await User.count({ where: { id: { [Op.in]: named as string[] }, role: "recruiter" } })
    : 0;
  if (known < named.length) throw createError("Only a recruiter can be put on this record", 400);
};
