import { Op, type Model, type ModelStatic, type SaveOptions } from "sequelize";
import { createError } from "../utils/appError";
import { isUuid } from "../utils/uuid";
import { Recruiter } from "./Recruiter";
import { User } from "./User";

/**
 * Work goes only to people of the team who are here. Someone who left stays on
 * what they did before, so only a person who is newly named is looked at.
 */
export const keepWithTeam = <Record extends Model>(model: ModelStatic<Record>, ...columns: (keyof Record & string)[]) =>
  model.addHook("beforeSave", async (record: Model, { transaction }: SaveOptions) => {
    const named = columns.filter((column) => record.changed(column as never)).map((column) => record.get(column));
    const people = [...new Set(named.filter((id) => !!id))] as string[];
    if (people.length === 0) return;
    const known = people.every(isUuid)
      ? await User.findAll({ where: { id: { [Op.in]: people } }, attributes: ["role", "status"], transaction })
      : [];
    // Within a company this counts only its own people.
    const colleagues = await Recruiter.count({ where: { user_id: { [Op.in]: people.filter(isUuid) } }, transaction });
    if (colleagues < people.length || known.some(({ role }) => role !== "recruiter")) {
      throw createError("Only a recruiter can be put on this record", 400);
    }
    if (known.some(({ status }) => status !== "active")) {
      throw createError("This person can't take on work now. Choose someone who is active in the team", 400);
    }
  });
