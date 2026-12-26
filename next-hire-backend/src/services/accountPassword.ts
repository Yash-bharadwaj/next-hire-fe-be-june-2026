import bcrypt from "bcrypt";
import { User } from "../models";
import { createError } from "../utils/appError";

/** Asked again before something that a stranger at an unlocked computer must not be able to do. */
export const assertPassword = async (userId: string, password: unknown) => {
  const user = await User.findByPk(userId, { attributes: ["id", "password"], rejectOnEmpty: true });
  if (typeof password !== "string" || !(await bcrypt.compare(password, user.password))) {
    throw createError("Your password isn't correct", 403);
  }
};
